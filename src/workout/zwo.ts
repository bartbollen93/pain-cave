import type { Block, Workout } from './types'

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
      }]
    case 'SteadyState': {
      const power = num(el, 'Power') ?? num(el, 'PowerLow')
      if (power === null) throw new ZwoError('<SteadyState> is missing Power')
      return [{ kind: 'steady', durationSec: req(el, 'Duration'), power }]
    }
    case 'FreeRide':
      return [num(el, 'ftptest') === 1
        ? { kind: 'free', durationSec: req(el, 'Duration'), ftpTest: true }
        : { kind: 'free', durationSec: req(el, 'Duration') }]
    case 'IntervalsT': {
      const repeat = req(el, 'Repeat')
      const on: Block = { kind: 'steady', durationSec: req(el, 'OnDuration'), power: req(el, 'OnPower') }
      const off: Block = { kind: 'steady', durationSec: req(el, 'OffDuration'), power: req(el, 'OffPower') }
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
