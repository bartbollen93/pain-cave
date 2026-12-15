import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useIdleCursor } from './useIdleCursor'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const fire = (type: string) => act(() => {
  document.dispatchEvent(new Event(type))
})

describe('useIdleCursor', () => {
  it('shows the pointer at first and hides it after the idle time', () => {
    const { result } = renderHook(() => useIdleCursor(true, 5000))
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(4999))
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBe(true)
  })

  it.each(['mousemove', 'mousedown', 'wheel'])('shows it again on %s and hides it after another idle time', type => {
    const { result } = renderHook(() => useIdleCursor(true, 5000))
    act(() => vi.advanceTimersByTime(5000))
    fire(type)
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(4999))
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBe(true)
  })

  it('never hides the pointer when switched off', () => {
    const { result } = renderHook(() => useIdleCursor(false, 5000))
    act(() => vi.advanceTimersByTime(60_000))
    expect(result.current).toBe(false)
  })

  it('leaves no timer behind after unmount', () => {
    const { unmount } = renderHook(() => useIdleCursor(true, 5000))
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
