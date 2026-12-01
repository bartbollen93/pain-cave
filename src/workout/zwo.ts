import { validCadence, type Block, type CadenceRange, type Workout } from './types'

export class ZwoError extends Error {}

function num(el: Element, name: string): number | null {
  const raw = el.getAttribute(name)
  if (raw === null) return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

function req(el: Element, name: string): number {
  const n = num(el, name)
  if (n === null) throw new ZwoError(`<${el.tagName}> is missing a valid ${name}`)
  return n
}

// Zwift writes a cadence target as a single Cadence (CadenceResting for the off part of IntervalsT), which becomes plus
// and minus 5 rpm around it, or as an explicit CadenceLow and CadenceHigh. Spread into the block; nothing when invalid.
const CADENCE_SPREAD_RPM = 5
function cadenceOf(el: Element, single = 'Cadence'): { cadence?: CadenceRange } {
  const low = num(el, 'CadenceLow')
  const high = num(el, 'CadenceHigh')
  const mid = num(el, single)
  const range = low !== null && high !== null
    ? validCadence({ low, high })
    : mid !== null ? validCadence({ low: mid - CADENCE_SPREAD_RPM, high: mid + CADENCE_SPREAD_RPM }) : null
  return range ? { cadence: range } : {}
}

function parseElement(el: Element): Block[] {
  switch (el.tagName) {
    case 'Warmup':
    case 'Cooldown':
    case 'Ramp':
      return [{
        kind: 'ramp',
        durationSec: req(el, 'Duration'),
        powerLow: req(el, 'PowerLow'),
        powerHigh: req(el, 'PowerHigh'),
        ...cadenceOf(el),
      }]
    case 'SteadyState': {
      const power = num(el, 'Power') ?? num(el, 'PowerLow')
      if (power === null) throw new ZwoError('<SteadyState> is missing Power')
      return [{ kind: 'steady', durationSec: req(el, 'Duration'), power, ...cadenceOf(el) }]
    }
    case 'FreeRide':
      return [num(el, 'ftptest') === 1
        ? { kind: 'free', durationSec: req(el, 'Duration'), ...cadenceOf(el), ftpTest: true }
        : { kind: 'free', durationSec: req(el, 'Duration'), ...cadenceOf(el) }]
    case 'IntervalsT': {
      const repeat = req(el, 'Repeat')
      const on: Block = { kind: 'steady', durationSec: req(el, 'OnDuration'), power: req(el, 'OnPower'), ...cadenceOf(el) }
      const off: Block = {
        kind: 'steady', durationSec: req(el, 'OffDuration'), power: req(el, 'OffPower'), ...cadenceOf(el, 'CadenceResting'),
      }
      return Array.from({ length: repeat }, () => [{ ...on }, { ...off }]).flat()
    }
    default:
      throw new ZwoError(`Unsupported element <${el.tagName}>`)
  }
}

export function parseZwo(xml: string, id: string): Workout {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new ZwoError('Not valid XML')
  }
  const workout = doc.getElementsByTagName('workout')[0]
  if (!workout) throw new ZwoError('Missing <workout> element')

  const blocks = Array.from(workout.children).flatMap(parseElement)
  const text = (tag: string) => doc.getElementsByTagName(tag)[0]?.textContent?.trim() ?? ''
  return {
    id,
    name: text('name'),
    description: text('description'),
    blocks,
    totalSec: blocks.reduce((sum, b) => sum + b.durationSec, 0),
  }
}
