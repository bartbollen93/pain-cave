import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { DEFAULT_SETTINGS } from '../storage/settings'
import { matchAction, bindingLabel, findConflict } from './shortcuts'
import { useShortcuts } from './useShortcuts'

const b = DEFAULT_SETTINGS.shortcuts

describe('matchAction', () => {
  it('matches space to togglePause', () => {
    expect(matchAction({ key: ' ', shiftKey: false }, b)).toBe('togglePause')
  })
  it('distinguishes shift on arrows', () => {
    expect(matchAction({ key: 'ArrowUp', shiftKey: false }, b)).toBe('up')
    expect(matchAction({ key: 'ArrowUp', shiftKey: true }, b)).toBe('bigUp')
  })
  it('matches letters case-insensitively', () => {
    expect(matchAction({ key: 'E', shiftKey: true }, b)).toBe('toggleErg')
    expect(matchAction({ key: 'e', shiftKey: false }, b)).toBe('toggleErg')
  })
  it('matches ? whatever the shift state', () => {
    expect(matchAction({ key: '?', shiftKey: true }, b)).toBe('help')
    expect(matchAction({ key: '?', shiftKey: false }, b)).toBe('help')
  })
  it('returns null for unbound keys', () => {
    expect(matchAction({ key: 'z', shiftKey: false }, b)).toBeNull()
  })
})

describe('findConflict', () => {
  it('reports the action already using a binding', () => {
    expect(findConflict(b, 'lap', { key: 'e' })).toBe('toggleErg')
  })
  it('ignores the action itself and free bindings', () => {
    expect(findConflict(b, 'toggleErg', { key: 'e' })).toBeNull()
    expect(findConflict(b, 'lap', { key: 'z' })).toBeNull()
  })
})

describe('bindingLabel', () => {
  it('formats labels', () => {
    expect(bindingLabel({ key: ' ' })).toBe('Space')
    expect(bindingLabel({ key: 'ArrowUp', shift: true })).toBe('Shift + Up')
    expect(bindingLabel({ key: 'ArrowLeft' })).toBe('Left')
    expect(bindingLabel({ key: 'e' })).toBe('E')
    expect(bindingLabel({ key: '?' })).toBe('?')
  })
})

describe('useShortcuts', () => {
  it('calls the handler and prevents default', () => {
    const lap = vi.fn()
    renderHook(() => useShortcuts(b, { lap }))
    const ev = new KeyboardEvent('keydown', { key: 'l', cancelable: true })
    window.dispatchEvent(ev)
    expect(lap).toHaveBeenCalledTimes(1)
    expect(ev.defaultPrevented).toBe(true)
  })
  it('ignores keys typed into an input', () => {
    const lap = vi.fn()
    renderHook(() => useShortcuts(b, { lap }))
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true }))
    expect(lap).not.toHaveBeenCalled()
    input.remove()
  })
  it('removes the listener on unmount', () => {
    const lap = vi.fn()
    const { unmount } = renderHook(() => useShortcuts(b, { lap }))
    unmount()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l' }))
    expect(lap).not.toHaveBeenCalled()
  })
  it('ignores key repeat for one-shot actions but still prevents default', () => {
    const togglePause = vi.fn()
    renderHook(() => useShortcuts(b, { togglePause }))
    const first = new KeyboardEvent('keydown', { key: ' ', cancelable: true })
    const rep = new KeyboardEvent('keydown', { key: ' ', repeat: true, cancelable: true })
    window.dispatchEvent(first)
    window.dispatchEvent(rep)
    expect(togglePause).toHaveBeenCalledTimes(1)
    expect(rep.defaultPrevented).toBe(true)
  })
  it('lets repeats through for up', () => {
    const up = vi.fn()
    renderHook(() => useShortcuts(b, { up }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', repeat: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', repeat: true }))
    expect(up).toHaveBeenCalledTimes(3)
  })
  it('lets a focused button take Space and Enter, but still handles other keys', () => {
    const togglePause = vi.fn()
    const up = vi.fn()
    renderHook(() => useShortcuts(b, { togglePause, up }))
    const button = document.createElement('button')
    document.body.appendChild(button)
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    button.dispatchEvent(space)
    expect(togglePause).not.toHaveBeenCalled()
    expect(space.defaultPrevented).toBe(false)
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    expect(up).toHaveBeenCalledOnce()
    button.remove()
  })
  it('leaves Space to elements inside a dialog', () => {
    const togglePause = vi.fn()
    renderHook(() => useShortcuts(b, { togglePause }))
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    const span = document.createElement('span')
    dialog.appendChild(span)
    document.body.appendChild(dialog)
    span.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(togglePause).not.toHaveBeenCalled()
    dialog.remove()
  })
})
