// Pure FTMS and Heart Rate byte encoding. All values little endian.

export const OP = {
  REQUEST_CONTROL: 0x00,
  RESISTANCE: 0x04,
  TARGET_POWER: 0x05,
  START: 0x07,
  STOP_PAUSE: 0x08,
  SIMULATION: 0x11,
  RESPONSE: 0x80,
} as const

export const RESULT_SUCCESS = 0x01
export const MAX_TARGET_W = 1000

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

// Saturates instead of wrapping, so 400 % grade never turns into a descent.
function sint16(v: number): [number, number] {
  const n = clamp(Math.round(Number.isFinite(v) ? v : 0), -32768, 32767)
  return [n & 0xff, (n >> 8) & 0xff]
}

function uint8(v: number): number {
  return clamp(Math.round(Number.isFinite(v) ? v : 0), 0, 255)
}

export function parseIndoorBikeData(view: DataView): {
  watts: number | null
  cadence: number | null
  speedKmh: number | null
} {
  const out = { watts: null as number | null, cadence: null as number | null, speedKmh: null as number | null }
  if (view.byteLength < 2) return out
  const flags = view.getUint16(0, true)
  let o = 2
  const has = (n: number) => o + n <= view.byteLength
  // Bit 0 is "More Data": when it is CLEAR, instantaneous speed is present.
  if (!(flags & 0x0001)) {
    if (!has(2)) return out
    out.speedKmh = view.getUint16(o, true) / 100
    o += 2
  }
  if (flags & 0x0002) o += 2 // average speed
  if (flags & 0x0004) {
    if (!has(2)) return out
    out.cadence = view.getUint16(o, true) / 2
    o += 2
  }
  if (flags & 0x0008) o += 2 // average cadence
  if (flags & 0x0010) o += 3 // total distance, uint24
  if (flags & 0x0020) o += 2 // resistance level
  if (flags & 0x0040) {
    if (!has(2)) return out
    out.watts = view.getInt16(o, true)
  }
  return out
}

export function encodeRequestControl(): Uint8Array {
  return new Uint8Array([OP.REQUEST_CONTROL])
}

export function encodeStart(): Uint8Array {
  return new Uint8Array([OP.START])
}

// Clamped to 0..1000 W; a non-finite value (sensor dropout) becomes 0 W.
export function encodeTargetPower(w: number): Uint8Array {
  const watts = Number.isFinite(w) ? clamp(w, 0, MAX_TARGET_W) : 0
  return new Uint8Array([OP.TARGET_POWER, ...sint16(watts)])
}

export function encodeResistance(level: number): Uint8Array {
  return new Uint8Array([OP.RESISTANCE, uint8(level)])
}

export function encodePause(): Uint8Array {
  return new Uint8Array([OP.STOP_PAUSE, 0x02])
}

// Wind 0 m/s, grade in 0.01 %, crr in 0.0001, cw in 0.01 kg/m.
export function encodeSimulation(gradePercent: number, crr: number, cw: number): Uint8Array {
  return new Uint8Array([OP.SIMULATION, 0, 0, ...sint16(gradePercent * 100), uint8(crr / 0.0001), uint8(cw / 0.01)])
}

// Flag bit 0 set means the value is uint16 instead of uint8. Throws RangeError on short data.
export function parseHeartRate(view: DataView): number {
  const flags = view.getUint8(0)
  return flags & 0x01 ? view.getUint16(1, true) : view.getUint8(1)
}
