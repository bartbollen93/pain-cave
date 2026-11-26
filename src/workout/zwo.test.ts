import fixture from './fixtures/tempo-3x8.zwo?raw'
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

it('marks a FreeRide with ftptest="1" as the FTP test block', () => {
  const w = parseZwo('<workout_file><workout><FreeRide Duration="1200" ftptest="1"/></workout></workout_file>', 'x')
  expect(w.blocks).toEqual([{ kind: 'free', durationSec: 1200, ftpTest: true }])
})
