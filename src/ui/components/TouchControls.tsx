import { useState, type ReactNode } from 'react'
import type { Position } from '../../physics/bikes'
import type { RideMode } from '../../ride/controller'
import { BUTTON_BASE, BUTTON_SECONDARY } from './buttons'

// The ride controls for touch screens, where there is no keyboard. Pinned to the bottom of the screen and
// hidden when the pointer is a mouse, where the shortcut bar takes its place.
// `gears`: the gears drive the trainer (ERG off, no workout, or a free block in the workout).
// `positions`: the riding positions with a CdA, so Position only shows when there is a choice.
type Props = {
  mode: RideMode; gears: boolean; hasWorkout: boolean
  gearIndex: number; gearTotal: number
  position: Position; positions: Position[]
  targetStepW: number; sessionStepPct: number
  onUp: () => void; onDown: () => void; onBigUp: () => void; onBigDown: () => void
  onPrevBlock: () => void; onNextBlock: () => void; onToggleErg: () => void
  onLap: () => void; onCyclePosition: () => void; onFullscreen: () => void
}

const POSITION_NAMES: Record<Position, string> = { hoods: 'Hoods', drops: 'Drops', aero: 'Aero' }

// A rocker: one raised body with its keys inside, the way a shifter paddle pair sits on a bar. The keys carry
// the btn marker but no kind and no fill of their own, so the body reads as one control and theme depth
// (insert-coin's drop shadow) stays off the keys inside it. Two keys side by side get a divider.
const ROCKER = 'flex h-16 items-stretch overflow-hidden rounded-2xl border border-border bg-panel-raised [&>button+button]:border-l-border'
const ROCKER_KEY = [
  BUTTON_BASE,
  'flex grow basis-0 items-center justify-center gap-0.5 border-transparent bg-transparent text-fg',
  'font-numeric text-xl font-semibold',
  'hover:bg-[color-mix(in_oklab,var(--panel-raised)_85%,var(--fg))]',
  'active:bg-[color-mix(in_oklab,var(--panel-raised)_75%,var(--fg))]',
  'disabled:hover:bg-transparent',
].join(' ')

// The quieter row under the rockers: icon over a short word, 56 px tall for a gloved or sweaty finger.
const TOOL = `${BUTTON_SECONDARY} flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-xs font-semibold`

function Rocker({ children }: { children: ReactNode }) {
  return <div className={ROCKER}>{children}</div>
}

function RockerKey({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} className={ROCKER_KEY} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

// The middle of a rocker: what it changes and by how much a press moves it.
function Caption({ name, step }: { name: string; step?: string }) {
  return (
    <span aria-hidden="true" className="flex min-w-16 flex-col items-center justify-center border-x border-border px-2 leading-tight">
      <span className="text-xs text-muted">{name}</span>
      {step ? <span className="font-numeric text-sm font-semibold text-fg">{step}</span> : null}
    </span>
  )
}

function Tool({ label, onClick, icon, text, pressed, expanded }: {
  label?: string; onClick: () => void; icon: ReactNode; text: string; pressed?: boolean; expanded?: boolean
}) {
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} aria-expanded={expanded} className={TOOL} onClick={onClick}>
      {icon}
      <span>{text}</span>
    </button>
  )
}

function Icon({ d, className = 'size-5' }: { d: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor"
      strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  )
}

const MINUS = 'M5 12h14'
const PLUS = 'M5 12h14M12 5v14'
const ICONS = {
  prev: 'M18 6 10 12l8 6V6ZM6 6v12',
  next: 'M6 6l8 6-8 6V6ZM18 6v12',
  lap: 'M5 21V4M5 4h12l-2.5 4L17 12H5',
  position: 'M4 18c4-1 6-4 8-8s4-5 8-6M14 18h6',
  fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  less: 'M6 15l6-6 6 6',
}

// ERG on shows a filled accent dot, the same mark as the ERG chip in the header; off shows an empty ring.
function ErgIcon({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className="flex size-5 items-center justify-center">
      <span className={`size-2.5 rounded-full ${on ? 'bg-accent' : 'border-2 border-muted'}`} />
    </span>
  )
}

export function TouchControls(p: Props) {
  const [more, setMore] = useState(false)
  const atLightest = p.gearIndex <= 1
  const atHeaviest = p.gearIndex >= p.gearTotal

  const adjust = p.gears ? (
    <Rocker>
      <RockerKey label="Three gears lighter" onClick={p.onBigDown} disabled={atLightest}>
        <Icon d={MINUS} className="size-4" />3
      </RockerKey>
      <RockerKey label="Lighter gear" onClick={p.onDown} disabled={atLightest}><Icon d={MINUS} className="size-7" /></RockerKey>
      <Caption name="Gear" step={`${p.gearIndex}/${p.gearTotal}`} />
      <RockerKey label="Heavier gear" onClick={p.onUp} disabled={atHeaviest}><Icon d={PLUS} className="size-7" /></RockerKey>
      <RockerKey label="Three gears heavier" onClick={p.onBigUp} disabled={atHeaviest}>
        <Icon d={PLUS} className="size-4" />3
      </RockerKey>
    </Rocker>
  ) : (
    <div className="grid grid-cols-2 gap-2">
      <Rocker>
        <RockerKey label={`Lower target ${p.targetStepW} W`} onClick={p.onDown}><Icon d={MINUS} className="size-6" /></RockerKey>
        <Caption name="Target" step={`${p.targetStepW} W`} />
        <RockerKey label={`Raise target ${p.targetStepW} W`} onClick={p.onUp}><Icon d={PLUS} className="size-6" /></RockerKey>
      </Rocker>
      <Rocker>
        <RockerKey label={`Lower session ${p.sessionStepPct}%`} onClick={p.onBigDown}><Icon d={MINUS} className="size-6" /></RockerKey>
        <Caption name="Session" step={`${p.sessionStepPct}%`} />
        <RockerKey label={`Raise session ${p.sessionStepPct}%`} onClick={p.onBigUp}><Icon d={PLUS} className="size-6" /></RockerKey>
      </Rocker>
    </div>
  )

  const lap = <Tool label="Lap" text="Lap" icon={<Icon d={ICONS.lap} />} onClick={() => { p.onLap(); setMore(false) }} />
  const position = p.positions.length > 1
    ? <Tool label="Next riding position" text={POSITION_NAMES[p.position]} icon={<Icon d={ICONS.position} />} onClick={p.onCyclePosition} />
    : null
  const fullscreen = <Tool label="Fullscreen" text="Fullscreen" icon={<Icon d={ICONS.fullscreen} />}
    onClick={() => { p.onFullscreen(); setMore(false) }} />

  // A free ride has room for everything in two rows. A workout needs block and ERG keys, so the rest goes behind More.
  // The fade above the strip lets the cards scroll under it instead of being cut off by a hard edge.
  return (
    <footer data-part="touch-controls"
      className={[
        'sticky bottom-0 -mx-4 hidden flex-col gap-2 bg-bg px-4 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        'pointer-coarse:flex sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10',
        'before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-linear-to-t before:from-bg before:to-transparent',
      ].join(' ')}>
      {p.hasWorkout && more ? (
        <div data-part="touch-more" className="grid grid-cols-4 gap-2">
          {lap}{position}{fullscreen}
        </div>
      ) : null}
      {adjust}
      <div className="grid grid-cols-4 gap-2">
        {p.hasWorkout ? (
          <>
            <Tool label="Previous block" text="Block" icon={<Icon d={ICONS.prev} />} onClick={p.onPrevBlock} />
            <Tool label="Next block" text="Block" icon={<Icon d={ICONS.next} />} onClick={p.onNextBlock} />
            <Tool label={p.mode === 'free' ? 'Back to ERG' : 'Stop ERG'} text="ERG" pressed={p.mode !== 'free'}
              icon={<ErgIcon on={p.mode !== 'free'} />} onClick={p.onToggleErg} />
            <Tool text={more ? 'Less' : 'More'} expanded={more} icon={<Icon d={more ? ICONS.less : ICONS.more} />}
              onClick={() => setMore(m => !m)} />
          </>
        ) : (
          <>{lap}{position}{fullscreen}</>
        )}
      </div>
    </footer>
  )
}
