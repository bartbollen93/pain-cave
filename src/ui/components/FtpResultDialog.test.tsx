import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FtpResultDialog } from './FtpResultDialog'

const complete = { complete: true, avgW: 265, ftpW: 252 } as const
const incomplete = { complete: false, seconds: 860 } as const

describe('FtpResultDialog', () => {
  it('shows the measured FTP and focuses the Use button', () => {
    render(<FtpResultDialog result={complete} currentFtp={236} onSave={async () => {}} onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'Your FTP' })).toBeInTheDocument()
    expect(screen.getByText('252 W')).toBeInTheDocument()
    expect(screen.getByText('95 % of 265 W, your 20 minute average. Current FTP 236 W.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Use 252 W' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Keep 236 W' })).toBeInTheDocument()
  })

  it('saves the FTP and then closes', async () => {
    const calls: string[] = []
    const onSave = vi.fn(async () => { calls.push('save') })
    const onClose = vi.fn(() => { calls.push('close') })
    render(<FtpResultDialog result={complete} currentFtp={236} onSave={onSave} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Use 252 W' }))
    expect(onSave).toHaveBeenCalledWith(252)
    expect(calls).toEqual(['save', 'close'])
  })

  it('keeps the dialog open and shows an alert when the save fails', async () => {
    const onClose = vi.fn()
    render(<FtpResultDialog result={complete} currentFtp={236} onSave={() => Promise.reject(new Error('x'))} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Use 252 W' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the FTP')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('returns focus to the primary button after a failed save so Escape still works', async () => {
    const onClose = vi.fn()
    render(<FtpResultDialog result={complete} currentFtp={236} onSave={() => Promise.reject(new Error('x'))} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Use 252 W' }))
    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: 'Use 252 W' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('closes on Escape without saving', async () => {
    const onSave = vi.fn(async () => {})
    const onClose = vi.fn()
    render(<FtpResultDialog result={complete} currentFtp={236} onSave={onSave} onClose={onClose} />)
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('keeps Keep as the way out without saving', async () => {
    const onSave = vi.fn(async () => {})
    const onClose = vi.fn()
    render(<FtpResultDialog result={complete} currentFtp={236} onSave={onSave} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Keep 236 W' }))
    expect(onClose).toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('explains an incomplete test and offers only OK', async () => {
    const onClose = vi.fn()
    render(<FtpResultDialog result={incomplete} currentFtp={236} onSave={async () => {}} onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'FTP test not complete' })).toBeInTheDocument()
    expect(screen.getByText('You rode 14:20 of the 20 minute test. Your FTP stays at 236 W.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Use/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(onClose).toHaveBeenCalled()
  })
})
