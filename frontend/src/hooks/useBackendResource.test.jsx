import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backoffDelay, isRetryableError, useBackendResource } from './useBackendResource'

const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { status })

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('helpers', () => {
  it('doubles the delay up to the cap', () => {
    expect([0, 1, 2, 3, 4].map((n) => backoffDelay(n, 1000, 8000))).toEqual([
      1000, 2000, 4000, 8000, 8000,
    ])
  })

  it('retries network/5xx errors but not 4xx', () => {
    expect(isRetryableError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isRetryableError(httpError(503))).toBe(true)
    expect(isRetryableError(httpError(404))).toBe(false)
    expect(isRetryableError(httpError(429))).toBe(false)
  })
})

describe('useBackendResource', () => {
  it('does not fetch while disabled, then fetches once when enabled', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: 1 })
    const { result, rerender } = renderHook(({ enabled }) => useBackendResource(fetcher, { enabled }), {
      initialProps: { enabled: false },
    })
    await flush(5000)
    expect(fetcher).not.toHaveBeenCalled()
    expect(result.current.status).toBe('idle')

    rerender({ enabled: true })
    await flush()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(result.current).toMatchObject({ status: 'success', data: { ok: 1 } })
  })

  it('retries with exponential backoff and then recovers', async () => {
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(httpError(503))
      .mockRejectedValueOnce(httpError(502))
      .mockResolvedValue('data')
    const { result } = renderHook(() => useBackendResource(fetcher, { baseDelayMs: 1000 }))

    await flush()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('loading')

    await flush(999)
    expect(fetcher).toHaveBeenCalledTimes(1)
    await flush(1)
    expect(fetcher).toHaveBeenCalledTimes(2)

    await flush(1999)
    expect(fetcher).toHaveBeenCalledTimes(2)
    await flush(1)
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(result.current).toMatchObject({ status: 'success', data: 'data' })
  })

  it('gives up after the retry limit instead of polling forever', async () => {
    const fetcher = vi.fn().mockRejectedValue(httpError(503))
    const { result } = renderHook(() => useBackendResource(fetcher, { retries: 2, baseDelayMs: 100 }))

    await flush(10_000)
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(result.current.status).toBe('error')
    await flush(60_000)
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('does not retry client errors automatically', async () => {
    const fetcher = vi.fn().mockRejectedValue(httpError(404))
    const { result } = renderHook(() => useBackendResource(fetcher))
    await flush(30_000)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('error')
    expect(result.current.error.status).toBe(404)
  })

  it('manual retry recovers from an error, and is ignored while loading', async () => {
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(httpError(404))
      .mockImplementationOnce(() => new Promise(() => {}))
    const { result } = renderHook(() => useBackendResource(fetcher))
    await flush()
    expect(result.current.status).toBe('error')

    act(() => result.current.retry())
    await flush()
    expect(result.current.status).toBe('loading')
    expect(fetcher).toHaveBeenCalledTimes(2)

    act(() => result.current.retry())
    act(() => result.current.retry())
    await flush()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('recovers after a manual retry succeeds', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(httpError(404)).mockResolvedValue('fresh')
    const { result } = renderHook(() => useBackendResource(fetcher))
    await flush()
    expect(result.current.status).toBe('error')
    act(() => result.current.retry())
    await flush()
    expect(result.current).toMatchObject({ status: 'success', data: 'fresh', error: null })
  })

  it('aborts a hanging request after the timeout and retries it', async () => {
    const signals = []
    const fetcher = vi.fn(({ signal }) => {
      signals.push(signal)
      return new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      })
    })
    renderHook(() => useBackendResource(fetcher, { timeoutMs: 5000, baseDelayMs: 100, retries: 1 }))
    await flush(5000)
    expect(signals[0].aborted).toBe(true)
    await flush(100)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('cancels the request and never updates state after unmount', async () => {
    let resolve
    let signal
    const fetcher = vi.fn((arg) => {
      signal = arg.signal
      return new Promise((r) => {
        resolve = r
      })
    })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result, unmount } = renderHook(() => useBackendResource(fetcher))
    await flush()
    unmount()
    expect(signal.aborted).toBe(true)

    await act(async () => {
      resolve('late')
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(result.current.status).toBe('loading')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(errorSpy).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  it('stops pending retries on unmount', async () => {
    const fetcher = vi.fn().mockRejectedValue(httpError(503))
    const { unmount } = renderHook(() => useBackendResource(fetcher, { baseDelayMs: 1000 }))
    await flush()
    unmount()
    await flush(60_000)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('uses initialData without fetching', async () => {
    const fetcher = vi.fn()
    const { result } = renderHook(() => useBackendResource(fetcher, { initialData: { cached: true } }))
    await flush(5000)
    expect(fetcher).not.toHaveBeenCalled()
    expect(result.current).toMatchObject({ status: 'success', data: { cached: true } })
  })
})
