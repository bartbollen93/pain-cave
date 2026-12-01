import fixture from './fixtures/tempo-3x8.zwo?raw'
import easySpin from '../../examples/easy-spin-45.zwo?raw'
import { parseZwo, ZwoError } from './zwo'

const wrap = (inner: string) =>
  `<workout_file><name>T</name><workout>${inner}</workout></workout_file>`

describe('parseZwo', () => {
  it('parses the tempo fixture into 8 blocks', () => {
    const w = parseZwo(fixture, 'w1')
    expect(w.name).toBe('Tempo 3 x 8')
    expect(w.blocks.map((b) => [b.kind, b.durationSec])).toEqual([
      ['ramp', 900], ['steady', 480], ['steady', 240], ['steady', 480],
      ['steady', 240], ['steady', 480], ['steady', 240], ['ramp', 600],
    ])
    expect(w.blocks[1]).toEqual({ kind: 'steady', durationSec: 480, power: 0.81 })
    expect(w.totalSec).toBe(3660)
    expect(w.id).toBe('w1')
  })

  it('parses SteadyState into one steady block', () => {
    const w = parseZwo(wrap('<SteadyState Duration="300" Power="0.9" />'), 'x')
    expect(w.blocks).toEqual([{ kind: 'steady', durationSec: 300, power: 0.9 }])
  })

  it('parses Ramp and FreeRide', () => {
    const w = parseZwo(
      wrap('<Ramp Duration="120" PowerLow="0.5" PowerHigh="1" /><FreeRide Duration="600" />'),
      'x',
    )
    expect(w.blocks).toEqual([
      { kind: 'ramp', durationSec: 120, powerLow: 0.5, powerHigh: 1 },
      { kind: 'free', durationSec: 600 },
    ])
  })

  it('ignores textevent elements inside a block', () => {
    const w = parseZwo(
      wrap('<SteadyState Duration="60" Power="0.5"><textevent timeoffset="0" message="Go" /></SteadyState>'),
      'x',
    )
    expect(w.blocks).toHaveLength(1)
  })

  it('throws ZwoError naming an unknown element', () => {
    expect(() => parseZwo(wrap('<MaxEffort Duration="10" />'), 'x')).toThrow(ZwoError)
    expect(() => parseZwo(wrap('<MaxEffort Duration="10" />'), 'x')).toThrow(/MaxEffort/)
  })

  it('throws ZwoError without a workout element or on non-XML', () => {
    expect(() => parseZwo('<workout_file><name>T</name></workout_file>', 'x')).toThrow(ZwoError)
    expect(() => parseZwo('not xml at all', 'x')).toThrow(ZwoError)
  })

  it('uses PowerLow when SteadyState has no Power', () => {
    const w = parseZwo(wrap('<SteadyState Duration="60" PowerLow="0.7" PowerHigh="0.7" />'), 'x')
    expect(w.blocks).toEqual([{ kind: 'steady', durationSec: 60, power: 0.7 }])
  })
})

describe('parseZwo cadence', () => {
  it('reads CadenceLow and CadenceHigh on any block', () => {
    const w = parseZwo(wrap(
      '<SteadyState Duration="60" Power="0.6" CadenceLow="105" CadenceHigh="110" />' +
      '<Ramp Duration="60" PowerLow="0.5" PowerHigh="0.6" CadenceLow="90" CadenceHigh="100" />' +
      '<FreeRide Duration="60" CadenceLow="85" CadenceHigh="95" />',
    ), 'x')
    expect(w.blocks.map((b) => b.cadence)).toEqual([{ low: 105, high: 110 }, { low: 90, high: 100 }, { low: 85, high: 95 }])
  })

  it('turns a single Cadence into plus and minus 5 rpm', () => {
    const w = parseZwo(wrap('<SteadyState Duration="60" Power="0.6" Cadence="95" />'), 'x')
    expect(w.blocks[0].cadence).toEqual({ low: 90, high: 100 })
  })

  it('gives IntervalsT Cadence to the on blocks and CadenceResting to the off blocks', () => {
    const w = parseZwo(wrap(
      '<IntervalsT Repeat="2" OnDuration="60" OffDuration="60" OnPower="0.6" OffPower="0.6" Cadence="108" CadenceResting="95" />',
    ), 'x')
    expect(w.blocks.map((b) => b.cadence)).toEqual([
      { low: 103, high: 113 }, { low: 90, high: 100 }, { low: 103, high: 113 }, { low: 90, high: 100 },
    ])
  })

  it('leaves out an invalid cadence range', () => {
    const w = parseZwo(wrap('<SteadyState Duration="60" Power="0.6" CadenceLow="110" CadenceHigh="100" />'), 'x')
    expect(w.blocks[0]).not.toHaveProperty('cadence')
  })

  it('reads the cadence ranges of the easy spin example', () => {
    const w = parseZwo(easySpin, 'x')
    expect(w.totalSec).toBe(2700)
    expect(w.blocks.map((b) => b.cadence?.low)).toEqual([90, 105, 90, 105, 90, 105, 90, 105, 90, 90])
    expect(w.blocks[1].cadence).toEqual({ low: 105, high: 110 })
  })
})

it('marks a FreeRide with ftptest="1" as the FTP test block', () => {
  const w = parseZwo('<workout_file><workout><FreeRide Duration="1200" ftptest="1"/></workout></workout_file>', 'x')
  expect(w.blocks).toEqual([{ kind: 'free', durationSec: 1200, ftpTest: true }])
})
