import { render, screen, within } from '@testing-library/react'
import type { UpcomingBlock } from '../../engine/session'
import { upNextLabel, upNextZone } from './upNext'
import { UpNextList } from './UpNextList'

const steady = (sec: number, power: number, w: number): UpcomingBlock => ({ block: { kind: 'steady', durationSec: sec, power }, targetW: w, endW: null })

describe('up next rows', () => {
  it('labels each kind of block', () => {
    expect(upNextLabel(steady(60, 1.12, 265))).toBe('1:00 @ 265 W')
    expect(upNextLabel(steady(90, 0.66, 155))).toBe('1:30 @ 155 W')
    expect(upNextLabel(steady(30, 1.2, 283))).toBe('0:30 @ 283 W')
    expect(upNextLabel({ block: { kind: 'ramp', durationSec: 300, powerLow: 0.6, powerHigh: 1 }, targetW: 150, endW: 250 })).toBe('5:00 150 to 250 W')
    expect(upNextLabel({ block: { kind: 'free', durationSec: 120 }, targetW: null, endW: null })).toBe('2:00 free')
    expect(upNextLabel({ block: { kind: 'free', durationSec: 1200, ftpTest: true }, targetW: null, endW: null })).toBe('20:00 FTP test')
  })

  it('colours a ramp by its higher end and leaves free blocks plain', () => {
    expect(upNextZone({ kind: 'ramp', durationSec: 600, powerLow: 0.6, powerHigh: 0.45 })).toBe(2)
    expect(upNextZone({ kind: 'steady', durationSec: 60, power: 1.12 })).toBe(5)
    expect(upNextZone({ kind: 'free', durationSec: 60 })).toBeNull()
  })
})

describe('UpNextList', () => {
  it('shows at most max rows and how many more follow', () => {
    render(<UpNextList upcoming={[1, 2, 3, 4, 5, 6].map(() => steady(60, 1.12, 265))} max={4} />)
    expect(screen.getByText('Up next')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Up next' })).getAllByText('1:00 @ 265 W')).toHaveLength(4)
    expect(screen.getByText('+2 more')).toBeInTheDocument()
  })

  it('shows a zone strip on a steady block and none on a free block', () => {
    const { container } = render(<UpNextList upcoming={[steady(60, 1.12, 265), { block: { kind: 'free', durationSec: 60 }, targetW: null, endW: null }]} max={4} />)
    const strips = container.querySelectorAll('[data-part="zone-strip"]')
    expect(strips[0]).toHaveClass('bg-zone-5')
    expect(strips[1].className).not.toMatch(/bg-zone/)
  })

  it('shows no overflow row when the rows fit exactly', () => {
    render(<UpNextList upcoming={[1, 2].map(() => steady(60, 1.12, 265))} max={2} />)
    expect(screen.queryByText(/more$/)).not.toBeInTheDocument()
  })

  it('says Last block when nothing follows', () => {
    render(<UpNextList upcoming={[]} max={4} />)
    expect(screen.getByText('Last block')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Up next' })).not.toBeInTheDocument()
  })
})
