import { bestPowers } from '../records/records'
import * as engine from '../engine/session'
import type { SessionState, SessionView } from '../engine/session'
import type { ConnectionState, HeartRateDevice, TrainerDevice } from '../devices/types'
import { hasFtpTest, isTestBlock } from '../ftpTest/ftpTest'
import { GEARS, gearCommand, type Gear } from '../gears/gears'
import { cadenceState, marginState, type MarginState } from '../metrics/margin'
import { blockRuns, blockScore, type BlockScore } from '../metrics/blockScore'
import { rideStats } from '../metrics/rideStats'
import { EMPTY_POWER, addPower, powerTotalAverage, rollingAverage, type PowerTotal, type Sample } from '../metrics/power'
import { hrZone, hrZoneUppers, type ZoneNumber } from '../metrics/zones'
import { steadySpeed, stepSpeed, type Position, type RiderParams } from '../physics/speed'
import { appendSamples, createRide, getSamples, updateRide, type Ride, type RideSample } from '../storage/rides'
import type { Settings } from '../storage/settings'
import type { Workout } from '../workout/types'
import { idleAutoPause, stepAutoPause, type AutoPauseState } from './autoPause'
import { assistFactor, normalAssist, softStart, stepAssist, type ErgAssist } from './ergAssist'

export type RideMode = 'erg' | 'free'
// The last Up, Down, Shift+Up or Shift+Down press. `seq` counts presses so the screen can react to a repeat.
// `target` says what moved: the ERG target (block or session step) or the gear.
export type Adjustment = { seq: number; dir: 'up' | 'down'; size: 'block' | 'session'; target: 'target' | 'gear' }
export type RideSnapshot = {
  session: SessionView | null; mode: RideMode; paused: boolean; connection: ConnectionState
  wattsAvg: number | null; wattsNow: number | null; targetW: number | null; margin: MarginState | null
  cadence: number | null; hr: number | null; hrZone: ZoneNumber | null
  // How the trainer holds the ERG target: easing in after a pause or eased off at low cadence. Null when it holds the
  // target in full or holds no ERG target.
  ergAssist: 'soft-start' | 'bailout' | null
  // The ride paused itself because the rider stopped pedalling, and resumes when they pedal again.
  autoPaused: boolean
  // The heart rate strap's connection, null when the ride has no strap.
  hrConnection: ConnectionState | null
  // The cadence range of the current block, in any mode, and how the cadence sits against it (null when not riding).
  cadenceRange: [number, number] | null; cadenceState: MarginState | null
  speedKmh: number; distanceKm: number; position: Position; gear: Gear
  rideSec: number; laps: number[]
  // Average power over moving time, and over the current block (null in free mode or before its first second).
  sessionAvgW: number | null; intervalAvgW: number | null
  // The last dropLoad on pause or finish was not confirmed: the trainer may still hold a load.
  loadReleaseFailed: boolean
  // True once finish() has completed, either called by the UI or because the workout ended.
  finished: boolean
  // True once this controller has run the clock at least once: the rider pressed Start (or Resume).
  begun: boolean
  // Intensity adjustments of the ERG workout: the offset of the current block in W and the session percentage.
  // Null in free mode or without a session, where the gears are the only adjustment.
  blockOffsetW: number | null; sessionPercent: number | null
  adjust: Adjustment | null
  // The score of the block the ride last moved out of, for the ride screen and the spoken cues.
  lastBlock: BlockScore | null
  // The FTP test so far: its average power and the seconds with power. Null outside the test block.
  ftpTest: { avgW: number | null; seconds: number } | null
}

export type RideDeps = {
  trainer: TrainerDevice
  hr?: HeartRateDevice
  settings: Settings
  workout: Workout | null
  now?: () => number
  resume?: Ride
}

const DEFAULT_RIDER_KG = 75
const FLUSH_EVERY = 5
const GEAR_INTERVAL_MS = 1000
const POWER_KEEP_MS = 11_000
const TRAINER_STALE_MS = 3000
const HR_STALE_MS = 5000
const POSITIONS: Position[] = ['hoods', 'drops', 'aero']

type WakeLockSentinelLike = { release(): Promise<void> }
type WakeLockLike = { request(type: 'screen'): Promise<WakeLockSentinelLike> }

function wakeLockApi(): WakeLockLike | null {
  if (typeof navigator === 'undefined') return null
  return (navigator as Navigator & { wakeLock?: WakeLockLike }).wakeLock ?? null
}

export class RideController {
  readonly rideId: string
  readonly name: string
  readonly workout: Workout | null
  readonly trainerName: string
  // The ride was restored from a saved one (a reload or a trainer reconnect), not started fresh.
  readonly restored: boolean

  private readonly trainer: TrainerDevice
  private hrDevice?: HeartRateDevice
  private hrConnection: ConnectionState | null = null
  private hrUnsubs: (() => void)[] = []
  private readonly settings: Settings
  private readonly now: () => number
  private readonly resumeFrom?: Ride
  private ride: Ride

  private session: SessionState | null
  private mode: RideMode
  private paused = true
  private started = false
  private begun = false
  // A ride record exists in storage. A fresh ride gets one at its first Start, so a ride that never began leaves nothing.
  private recorded: boolean
  private pausing = false
  private finishing: Promise<Ride> | null = null
  private finished = false
  private disposed = false
  private loadReleaseFailed = false
  private connection: ConnectionState = 'connecting'

  // Moving time: only unpaused time counts.
  private movingMsBanked: number
  private movingSince: number | null = null
  private recordedSec: number // samples recorded so far; the next sample has t = recordedSec
  private buffer: RideSample[] = []
  private flushChain: Promise<void> = Promise.resolve()

  private power: Sample[] = []
  // Seconds without power are skipped, the same rule as the summary and the .fit file.
  private sessionPower: PowerTotal = EMPTY_POWER
  private intervalIndex: number | null = null
  private intervalPower: PowerTotal = EMPTY_POWER
  // The samples of the block being ridden, scored once the ride moves into another block.
  private blockRun: RideSample[] = []
  private lastBlock: BlockScore | null = null
  // Power of the FTP test block, in both modes. Saved on the ride so a reload keeps it.
  private ftpTestPower: PowerTotal
  // FTMS can split a reading over packets: each field keeps its last value until it is stale.
  private wattsNow: number | null = null
  private lastWattsAt = -Infinity
  private cadence: number | null = null
  private lastCadenceAt = -Infinity
  private hr: number | null = null
  private lastHrAt = -Infinity

  private speedMs = 0
  private distanceM = 0
  private gearIndex: number
  private position: Position
  private laps: number[]

  // Trainer commands. `epoch` invalidates replies from before a pause, resume or mode change.
  private epoch = 0
  private assist: ErgAssist = normalAssist()
  private autoPause: AutoPauseState = idleAutoPause()
  private autoPausedNow = false
  private lastSentTarget: number | null = null
  // Epoch of the command still awaiting a reply, or null. A reply from an older epoch blocks nothing.
  private targetInFlight: number | null = null
  private lastGearAt = -Infinity
  private gearInFlight: number | null = null
  private lastAdjust: Adjustment | null = null

  private wakeLock: WakeLockSentinelLike | null = null
  private wakeLockPending = false
  private listeners = new Set<(s: RideSnapshot) => void>()
  private unsubs: (() => void)[] = []
  private snapshot: RideSnapshot

  constructor(deps: RideDeps) {
    this.trainer = deps.trainer
    this.hrDevice = deps.hr
    this.settings = deps.settings
    this.now = deps.now ?? Date.now
    this.resumeFrom = deps.resume

    const r = deps.resume
    if (r) {
      // A saved session is stored paused; be defensive about one that is not.
      this.session = r.session ? { ...r.session, runningSince: null } : null
      this.ride = { ...r, status: 'active' }
      this.recordedSec = r.durationSec
      this.laps = [...r.laps]
    } else {
      this.session = deps.workout ? engine.createSession(deps.workout, deps.settings.ftp) : null
      this.ride = {
        id: crypto.randomUUID(),
        workoutId: deps.workout?.id ?? null,
        name: deps.workout?.name ?? 'Free ride',
        startedAt: this.now(),
        status: 'active',
        session: this.session,
        laps: [],
        durationSec: 0,
      }
      this.recordedSec = 0
      this.laps = []
    }
    this.rideId = this.ride.id
    this.name = this.ride.name
    this.workout = this.session?.workout ?? null
    this.trainerName = deps.trainer.name
    this.restored = deps.resume !== undefined
    this.ftpTestPower = r?.ftpTestPower ?? EMPTY_POWER
    this.recorded = this.restored
    this.movingMsBanked = this.recordedSec * 1000
    // A resumed ride keeps ERG off, the gear and the position it was saved with, when they are valid.
    this.mode = this.session && r?.mode !== 'free' ? 'erg' : 'free'
    const g = r?.gearIndex
    this.gearIndex =
      typeof g === 'number' && Number.isInteger(g) && g >= 1 && g <= GEARS.length ? g : clampGear(deps.settings.startGear)
    const p = r?.position
    this.position =
      p && POSITIONS.includes(p) && deps.settings.cda[p] != null
        ? p
        : (POSITIONS.find(x => deps.settings.cda[x] !== null) ?? 'hoods')
    this.ride = { ...this.ride, mode: this.mode, gearIndex: this.gearIndex, position: this.position }

    this.unsubs.push(
      this.trainer.onData(d => {
        const t = this.now()
        if (d.cadence !== null) {
          this.cadence = d.cadence
          this.lastCadenceAt = t
        }
        if (d.watts !== null) {
          this.wattsNow = d.watts
          this.lastWattsAt = t
          this.power.push({ t, watts: d.watts })
          const from = t - POWER_KEEP_MS
          while (this.power.length && this.power[0].t <= from) this.power.shift()
        }
      }),
      this.trainer.onState(s => this.onTrainerState(s)),
    )
    if (this.hrDevice) this.listenToHr(this.hrDevice)
    if (typeof window !== 'undefined') {
      const onUnload = () => {
        this.trainer.dropLoad().catch(() => {})
      }
      window.addEventListener('beforeunload', onUnload)
      this.unsubs.push(() => window.removeEventListener('beforeunload', onUnload))
    }
    if (typeof document !== 'undefined') {
      const onVisible = () => {
        if (document.visibilityState !== 'visible' || !this.isRiding() || !this.settings.keepAwake) return
        // The browser releases the lock when the page is hidden; drop the stale sentinel and ask again.
        this.wakeLock = null
        void this.requestWakeLock()
      }
      document.addEventListener('visibilitychange', onVisible)
      this.unsubs.push(() => document.removeEventListener('visibilitychange', onVisible))
    }
    this.snapshot = this.computeSnapshot()
  }

  // Starts the clock, unless `paused` is set or the trainer is disconnected: then the rider starts it with togglePause.
  async start(opts: { paused?: boolean } = {}): Promise<void> {
    if (this.started || this.finished || this.disposed) return
    this.started = true
    if (this.resumeFrom) {
      try {
        const samples = await getSamples(this.rideId)
        const last = samples.at(-1)
        if (last) this.distanceM = last.distanceM
        this.sessionPower = samples.reduce((total, x) => addPower(total, x.watts), EMPTY_POWER)
        const runs = blockRuns(samples)
        this.blockRun = runs.at(-1) ?? []
        const before = runs.at(-2)
        this.lastBlock = before ? blockScore(before, this.settings.marginPct) : null
      } catch (e) {
        console.warn('Could not read the saved samples', e)
      }
    }
    if (!opts.paused && this.connection !== 'disconnected') this.resume()
    this.emit()
  }

  // Called every 250 ms by useRide; safe to call late, every value comes from now().
  async tick(): Promise<void> {
    if (this.finished || this.finishing || this.disposed) return
    const now = this.now()
    let flush: Promise<void> | null = null
    if (this.isRiding()) {
      this.recordUpTo(now)
      if (this.session && engine.view(this.session, now).finished) {
        await this.finish()
        return
      }
      if (this.buffer.length >= FLUSH_EVERY) flush = this.flush()
      this.stepAssist(now)
      if (await this.stepAutoPause(now)) return
      this.sendCommand(now)
    } else if (this.autoPausedNow && this.connection === 'connected' && !this.pausing) {
      await this.stepAutoPause(now)
    }
    this.emit()
    if (flush) await flush
  }

  async togglePause(): Promise<void> {
    if (this.finished || this.finishing || this.pausing || !this.started || this.disposed) return
    // A pause or resume by the rider: from now on the rider decides.
    this.autoPausedNow = false
    this.autoPause = idleAutoPause()
    if (!this.paused) {
      await this.pause(false)
    } else {
      if (this.connection === 'disconnected') return
      this.resume()
      this.emit()
    }
  }

  // Drops the load first, then stops the clock. `auto`: the rider stopped pedalling, so pedalling resumes the ride.
  // The flag is set before the pause shows and before the save, so a rider's own pause during the save stays theirs.
  private async pause(auto: boolean): Promise<void> {
    const t0 = this.now()
    this.recordUpTo(t0)
    this.pausing = true
    this.epoch++
    try {
      await this.trainer.dropLoad()
      this.loadReleaseFailed = false
    } catch {
      this.loadReleaseFailed = true
    }
    this.stopRiding(t0)
    this.pausing = false
    // A trainer that dropped meanwhile is reconnected and resumed by hand.
    this.autoPausedNow = auto && this.connection === 'connected'
    this.emit()
    await this.flush()
  }


  up(): void {
    this.adjust(1, 'block')
  }
  down(): void {
    this.adjust(-1, 'block')
  }
  bigUp(): void {
    this.adjust(1, 'session')
  }
  bigDown(): void {
    this.adjust(-1, 'session')
  }

  nextBlock(): void {
    this.skip(1)
  }
  prevBlock(): void {
    this.skip(-1)
  }

  toggleErg(): void {
    if (!this.session || this.finished) return
    this.mode = this.mode === 'erg' ? 'free' : 'erg'
    this.resetCommands()
    this.emit()
  }

  cyclePosition(): void {
    const available = POSITIONS.filter(p => this.settings.cda[p] !== null)
    if (available.length === 0) return
    const i = available.indexOf(this.position)
    this.position = available[(i + 1) % available.length]
    this.emit()
  }

  lap(): void {
    if (!this.started || this.finished) return
    this.laps.push(this.rideSec(this.now()))
    this.emit()
  }

  finish(): Promise<Ride> {
    this.finishing ??= this.doFinish()
    return this.finishing
  }

  subscribe(cb: (s: RideSnapshot) => void): () => void {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }

  // True once the ride is in storage: a restored ride, or a fresh one after its first Start.
  get hasRecord(): boolean {
    return this.recorded
  }

  getSnapshot(): RideSnapshot {
    return this.snapshot
  }

  // Removes device and window listeners without touching the trainer, and saves what is buffered.
  // Resolves once the samples and the ride record are written (best effort: a failed write is logged).
  // finish() calls it too.
  dispose(): Promise<void> {
    if (this.disposed) return this.flushChain
    if (this.isRiding()) this.recordUpTo(this.now())
    this.disposed = true
    for (const off of this.unsubs.splice(0)) off()
    for (const off of this.hrUnsubs.splice(0)) off()
    this.releaseWakeLock()
    return this.started && !this.finished ? this.flush() : this.flushChain
  }

  private async doFinish(): Promise<Ride> {
    const t0 = this.now()
    if (!this.paused || this.pausing) {
      this.recordUpTo(t0)
      this.epoch++
      try {
        await this.trainer.dropLoad()
        this.loadReleaseFailed = false
      } catch {
        this.loadReleaseFailed = true
      }
      if (!this.paused) this.stopRiding(t0)
    }
    this.ride = { ...this.ride, status: 'done' }
    await this.flush()
    await this.cacheStats()
    this.finished = true
    await this.dispose()
    this.emit()
    return this.ride
  }

  // The overview reads these instead of the samples. A ride that was never recorded has none to cache.
  private async cacheStats(): Promise<void> {
    if (!this.recorded) return
    try {
      const samples = await getSamples(this.rideId)
      this.ride = { ...this.ride, ...rideStats(samples), bestPowers: bestPowers(samples) }
      await this.flushChain
      await this.store(() => updateRide(this.ride))
    } catch (e) {
      console.warn('Could not cache the ride statistics', e)
    }
  }

  private onTrainerState(s: ConnectionState): void {
    this.connection = s
    if (s === 'disconnected') {
      // After a disconnect the rider reconnects and resumes by hand.
      this.autoPausedNow = false
      this.resetCommands()
      if (this.isRiding() && !this.pausing) {
        // The load cannot be dropped without a connection: pause and save what we have.
        const t = this.now()
        this.recordUpTo(t)
        this.stopRiding(t)
        void this.flush()
      }
    }
    if (this.started) this.emit()
  }

  private isRiding(): boolean {
    return this.started && !this.paused && !this.pausing && !this.finished && !this.disposed
  }

  private resume(): void {
    const now = this.now()
    if (this.session) this.session = engine.start(this.session, now)
    this.movingSince = now
    this.paused = false
    this.begun = true
    if (!this.recorded) {
      this.recorded = true
      this.ride = { ...this.ride, startedAt: now }
      const record = this.ride
      this.flushChain = this.flushChain.then(async () => {
        await this.store(() => createRide(record))
      })
    }
    this.loadReleaseFailed = false
    this.resetCommands()
    this.assist = softStart(now, this.settings.softStart)
    if (this.settings.keepAwake) void this.requestWakeLock()
  }

  private stopRiding(at: number): void {
    if (this.session) this.session = engine.pause(this.session, at)
    if (this.movingSince !== null) {
      this.movingMsBanked += Math.max(0, at - this.movingSince)
      this.movingSince = null
    }
    this.paused = true
    this.releaseWakeLock()
  }

  private movingMs(now: number): number {
    return this.movingMsBanked + (this.movingSince !== null ? Math.max(0, now - this.movingSince) : 0)
  }

  private rideSec(now: number): number {
    return Math.floor(this.movingMs(now) / 1000)
  }

  private rider(): RiderParams {
    const cda =
      this.settings.cda[this.position] ?? POSITIONS.map(p => this.settings.cda[p]).find(c => c !== null) ?? 0.32
    return { riderKg: this.settings.riderKg ?? DEFAULT_RIDER_KG, bikeKg: this.settings.bikeKg, cda }
  }

  private targetNow(now: number): number | null {
    if (this.mode !== 'erg' || !this.session) return null
    return engine.view(this.session, now).targetW
  }

  // Unlike the target, the cadence range holds with ERG off: riding on the gears is when it matters most.
  private cadenceRangeAt(now: number): [number, number] | null {
    if (!this.session) return null
    const c = engine.view(this.session, now).block.cadence
    return c ? [c.low, c.high] : null
  }

  // ERG off, no workout, or a free block in the workout: the gears drive the trainer.
  private gearsActive(now: number): boolean {
    return this.targetNow(now) === null
  }

  // Records one sample per whole ride second up to `now`; a late call records the missed seconds.
  private recordUpTo(now: number): void {
    const upTo = this.rideSec(now)
    if (upTo <= this.recordedSec) return
    const watts1s = rollingAverage(this.power, now, 1)
    const rider = this.rider()
    const cadence = this.currentCadence(now)
    const hr = this.currentHr(now)
    for (let s = this.recordedSec; s < upTo; s++) {
      // The target of the block this second was ridden in, the same moment addToInterval picks the block at.
      const midSecond = now - (upTo - s - 0.5) * 1000
      const targetW = this.targetNow(midSecond)
      const p = watts1s ?? 0
      this.sessionPower = addPower(this.sessionPower, watts1s)
      const block = this.addToInterval(s, upTo, now, watts1s)
      this.speedMs = this.mode === 'erg' && targetW !== null ? steadySpeed(p, rider) : stepSpeed(this.speedMs, p, 1, rider)
      this.distanceM += this.speedMs
      const sample: RideSample = {
        t: s,
        watts: watts1s === null ? null : Math.round(watts1s),
        cadence,
        hr,
        speedMs: this.speedMs,
        distanceM: this.distanceM,
        targetW,
        block,
        cadenceRange: this.cadenceRangeAt(midSecond),
      }
      this.buffer.push(sample)
      this.trackBlock(sample)
    }
    this.recordedSec = upTo
  }

  // Counts second `s` towards the block it was ridden in, taken at the middle of that second.
  // Returns that block, or null without a workout.
  private addToInterval(s: number, upTo: number, now: number, watts: number | null): number | null {
    if (!this.session) return null
    const index = engine.view(this.session, now - (upTo - s - 0.5) * 1000).blockIndex
    if (index !== this.intervalIndex) {
      this.intervalIndex = index
      this.intervalPower = EMPTY_POWER
    }
    this.intervalPower = addPower(this.intervalPower, watts)
    const block = this.session.workout.blocks[index]
    if (block && isTestBlock(block)) this.ftpTestPower = addPower(this.ftpTestPower, watts)
    return index
  }

  private trackBlock(sample: RideSample): void {
    if (sample.block == null) return
    if (this.blockRun.length && this.blockRun[0].block !== sample.block) {
      this.lastBlock = blockScore(this.blockRun, this.settings.marginPct)
      this.blockRun = []
    }
    this.blockRun.push(sample)
  }

  private flush(): Promise<void> {
    if (!this.recorded) return this.flushChain
    const batch = this.buffer.splice(0)
    this.ride = {
      ...this.ride,
      session: this.session ? engine.pause(this.session, this.now()) : null,
      laps: [...this.laps],
      durationSec: this.recordedSec,
      mode: this.mode,
      gearIndex: this.gearIndex,
      position: this.position,
      ...(this.workout && hasFtpTest(this.workout) ? { ftpTestPower: this.ftpTestPower } : {}),
    }
    const record = this.ride
    this.flushChain = this.flushChain.then(async () => {
      if (batch.length) {
        const ok = await this.store(() => appendSamples(this.rideId, batch))
        if (!ok) {
          this.buffer.unshift(...batch)
          return
        }
      }
      await this.store(() => updateRide(record))
    })
    return this.flushChain
  }

  private async store(fn: () => Promise<void>): Promise<boolean> {
    try {
      await fn()
      return true
    } catch (e) {
      console.warn('Could not save the ride', e)
      return false
    }
  }

  private sendCommand(now: number): void {
    if (this.connection !== 'connected') return
    const epoch = this.epoch
    if (!this.gearsActive(now)) {
      const target = Math.round(this.targetNow(now)! * assistFactor(this.assist, now))
      if (target === this.lastSentTarget || this.targetInFlight === epoch) return
      this.targetInFlight = epoch
      const settle = (sent: boolean) => {
        if (epoch !== this.epoch) return
        this.targetInFlight = null
        // Not sent: the next tick tries again.
        if (sent) this.lastSentTarget = target
      }
      this.trainer.setTargetPower(target).then(
        () => settle(true),
        () => settle(false),
      )
      return
    }
    if (now - this.lastGearAt < GEAR_INTERVAL_MS || this.gearInFlight === epoch) return
    this.lastGearAt = now
    this.lastSentTarget = null
    this.gearInFlight = epoch
    const cadence = this.currentCadence(now) ?? 0
    const settle = () => {
      if (this.gearInFlight === epoch) this.gearInFlight = null
    }
    this.trainer.send(gearCommand(GEARS[this.gearIndex - 1], cadence, this.rider())).then(settle, settle)
  }

  // Only while the trainer holds an ERG target. On the gears the fallback ends and its count starts over; a soft start
  // keeps running, so a resume in a free block still eases into the next ERG block.
  // Only in an ERG block of a begun ride. True when it paused the ride, so the tick stops there.
  private async stepAutoPause(now: number): Promise<boolean> {
    const riding = this.isRiding()
    if (!this.settings.autoPause || (riding && this.gearsActive(now))) {
      this.autoPause = idleAutoPause()
      return false
    }
    const { state, action } = stepAutoPause(this.autoPause, now, this.currentCadence(now), riding)
    this.autoPause = state
    if (action === 'pause') {
      if (this.pausing || this.finishing) return true
      await this.pause(true)
      return true
    }
    if (action === 'resume') {
      this.autoPausedNow = false
      this.resume()
    }
    return false
  }

  private stepAssist(now: number): void {
    if (this.gearsActive(now)) {
      if (this.assist.phase === 'bailout') this.assist = normalAssist()
      else if (this.assist.lowSince !== null) this.assist = { ...this.assist, lowSince: null }
      return
    }
    this.assist = stepAssist(this.assist, now, this.currentCadence(now), {
      bailout: this.settings.ergBailout, softStart: this.settings.softStart,
    })
  }

  // The assist the rider sees: only while the trainer holds an ERG target.
  private ergAssistNow(now: number): 'soft-start' | 'bailout' | null {
    if (!this.isRiding() || this.gearsActive(now) || this.assist.phase === 'normal') return null
    return this.assist.phase
  }

  private resetCommands(): void {
    this.epoch++
    this.lastSentTarget = null
    this.lastGearAt = -Infinity
  }

  private adjust(dir: 1 | -1, size: 'block' | 'session'): void {
    if (this.finished) return
    const now = this.now()
    const ergTarget = this.session !== null && !this.gearsActive(now)
    this.lastAdjust = {
      seq: (this.lastAdjust?.seq ?? 0) + 1, dir: dir === 1 ? 'up' : 'down', size, target: ergTarget ? 'target' : 'gear',
    }
    if (this.session && ergTarget) {
      this.session =
        size === 'block'
          ? engine.adjustBlock(this.session, now, dir * this.settings.targetStepW)
          : engine.adjustSession(this.session, dir * this.settings.sessionStepPct)
    } else {
      this.gearIndex = clampGear(this.gearIndex + dir * (size === 'block' ? 1 : 3))
    }
    this.emit()
  }

  private skip(dir: 1 | -1): void {
    if (!this.session || this.mode !== 'erg' || this.finished) return
    this.session = engine.skip(this.session, this.now(), dir)
    // Landing at or before the test block starts a new attempt: only the latest one counts.
    const firstTest = this.session.workout.blocks.findIndex(isTestBlock)
    if (firstTest >= 0 && engine.view(this.session, this.now()).blockIndex <= firstTest) this.ftpTestPower = EMPTY_POWER
    this.emit()
  }

  private currentCadence(now: number): number | null {
    return now - this.lastCadenceAt <= TRAINER_STALE_MS ? this.cadence : null
  }

  private currentHr(now: number): number | null {
    return this.hr !== null && now - this.lastHrAt <= HR_STALE_MS ? this.hr : null
  }

  // One request at a time: a second one while the first is pending would leave a sentinel nobody releases.
  private async requestWakeLock(): Promise<void> {
    const api = wakeLockApi()
    if (!api || this.wakeLock || this.wakeLockPending) return
    this.wakeLockPending = true
    try {
      const lock = await api.request('screen')
      if (this.isRiding() && !this.wakeLock) this.wakeLock = lock
      else lock.release().catch(() => {})
    } catch {
      // Denied or not visible: riding works without it.
    } finally {
      this.wakeLockPending = false
    }
  }

  get heartRate(): HeartRateDevice | undefined {
    return this.hrDevice
  }

  get hrName(): string | null {
    return this.hrDevice?.name ?? null
  }

  // Takes a new strap, for one reconnected during the ride, and lets the old one go. A device object with the
  // same id shares its connection with the new one, so that one is not disconnected. After dispose the
  // ride takes nothing: the new strap is let go instead.
  setHeartRate(device: HeartRateDevice | null): void {
    if (this.disposed) {
      device?.disconnect().catch(() => {})
      return
    }
    const old = this.hrDevice
    if (device === old) return
    for (const off of this.hrUnsubs.splice(0)) off()
    this.hr = null
    this.hrConnection = null
    this.hrDevice = device ?? undefined
    if (old && old.id !== device?.id) old.disconnect().catch(() => {})
    if (device) this.listenToHr(device)
    this.emit()
  }

  private listenToHr(device: HeartRateDevice): void {
    this.hrUnsubs.push(
      device.onHr(bpm => {
        // A strap without skin contact can report 0: that is no reading, not a heart rate.
        this.hr = bpm > 0 ? bpm : null
        this.lastHrAt = this.now()
      }),
      device.onState(s => {
        this.hrConnection = s
        if (s === 'disconnected') this.hr = null
        // onState calls back straight away; the constructor computes the first snapshot itself.
        if (this.snapshot) this.emit()
      }),
    )
  }

  private releaseWakeLock(): void {
    const lock = this.wakeLock
    this.wakeLock = null
    lock?.release().catch(() => {})
  }

  private computeSnapshot(): RideSnapshot {
    const now = this.now()
    const view = this.session ? engine.view(this.session, now) : null
    const avg = rollingAverage(this.power, now, this.settings.powerWindowSec)
    const wattsAvg = avg === null ? null : Math.round(avg)
    const targetW = this.mode === 'erg' ? (view?.targetW ?? null) : null
    const hr = this.currentHr(now)
    const cadence = this.currentCadence(now)
    const cadenceRange = this.cadenceRangeAt(now)
    const ergAssist = this.ergAssistNow(now)
    return {
      session: view,
      mode: this.mode,
      paused: this.paused || this.finished,
      connection: this.connection,
      wattsAvg,
      wattsNow: now - this.lastWattsAt <= TRAINER_STALE_MS ? this.wattsNow : null,
      targetW,
      // Paused or not yet started: the trainer holds no target, so the power is not judged against one.
      // Nor while the trainer eases in or is eased off: the rider is not asked to hold the target then.
      margin: this.isRiding() && targetW !== null && wattsAvg !== null && ergAssist === null
        ? marginState(wattsAvg, targetW, this.settings.marginPct) : null,
      ergAssist,
      autoPaused: this.autoPausedNow && this.paused,
      cadence,
      cadenceRange,
      // Judged like the power margin: only while riding.
      cadenceState: this.isRiding() && cadenceRange ? cadenceState(cadence, cadenceRange[0], cadenceRange[1]) : null,
      hr,
      hrZone: hr === null ? null : hrZone(hr, hrZoneUppers(this.settings.hrZones)),
      hrConnection: this.hrDevice ? this.hrConnection : null,
      speedKmh: this.speedMs * 3.6,
      distanceKm: this.distanceM / 1000,
      position: this.position,
      gear: GEARS[this.gearIndex - 1],
      rideSec: this.rideSec(now),
      laps: [...this.laps],
      sessionAvgW: powerTotalAverage(this.sessionPower),
      intervalAvgW:
        this.mode === 'erg' && view && this.intervalIndex === view.blockIndex
          ? powerTotalAverage(this.intervalPower)
          : null,
      loadReleaseFailed: this.loadReleaseFailed,
      finished: this.finished,
      begun: this.begun,
      blockOffsetW: this.mode === 'erg' && this.session && view ? (this.session.blockOffsetW[view.blockIndex] ?? 0) : null,
      sessionPercent: this.mode === 'erg' && this.session ? this.session.sessionPercent : null,
      adjust: this.lastAdjust,
      lastBlock: this.lastBlock,
      ftpTest:
        view && isTestBlock(view.block)
          ? { avgW: powerTotalAverage(this.ftpTestPower), seconds: this.ftpTestPower.count }
          : null,
    }
  }

  private emit(): void {
    this.snapshot = this.computeSnapshot()
    for (const cb of [...this.listeners]) cb(this.snapshot)
  }
}

function clampGear(i: number): number {
  return Math.min(GEARS.length, Math.max(1, Math.round(i)))
}
