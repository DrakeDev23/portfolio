import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBackendWake } from './useBackendWake'

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))
const down = () => Promise.resolve({ ok: false, status: 503 })
const up = () => Promise.resolve({ ok: true, status: 200 })

let fetchMock
beforeEach(() => {
  vi.useFakeTimers()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useBackendWake', () => {
  it('pings /health and becomes ready on the first success', async () => {
    fetchMock.mockImplementation(up)
    const { result } = renderHook(() => useBackendWake('https://api.test/'))
    await flush()
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/health')
    expect(result.current.status).toBe('ready')
    await flush(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('backs off between failed pings (1s, 2s, 4s, 6s, 8s, 8s)', async () => {
    fetchMock.mockImplementation(down)
    renderHook(() => useBackendWake('https://api.test'))
    await flush()
    const expectCalls = (n) => expect(fetchMock).toHaveBeenCalledTimes(n)
    expectCalls(1)
    await flush(1000); expectCalls(2)
    await flush(1999); expectCalls(2)
    await flush(1); expectCalls(3)
    await flush(4000); expectCalls(4)
    await flush(6000); expectCalls(5)
    await flush(8000); expectCalls(6)
    await flush(7999); expectCalls(6)
    await flush(1); expectCalls(7)
  })

  it('becomes ready once the server wakes up', async () => {
    fetchMock.mockImplementationOnce(down).mockImplementationOnce(down).mockImplementation(up)
    const { result } = renderHook(() => useBackendWake('https://api.test'))
    await flush()
    expect(result.current.status).toBe('waking')
    await flush(3000)
    expect(result.current.status).toBe('ready')
    expect(result.current.attempts).toBe(3)
  })

  it('treats a hanging request as a failed ping', async () => {
    fetchMock.mockImplementation(
      (_url, { signal }) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
    )
    renderHook(() => useBackendWake('https://api.test'))
    await flush(10_000)
    await flush(1000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives up after 90s, stops pinging, and retry() starts over', async () => {
    fetchMock.mockImplementation(down)
    const { result } = renderHook(() => useBackendWake('https://api.test'))
    await flush(90_000)
    expect(result.current.status).toBe('failed')
    const callsAtGiveUp = fetchMock.mock.calls.length
    await flush(120_000)
    expect(fetchMock).toHaveBeenCalledTimes(callsAtGiveUp)

    fetchMock.mockImplementation(up)
    act(() => result.current.retry())
    await flush()
    expect(result.current.status).toBe('ready')
  })

  it('stops pinging and does not update state after unmount', async () => {
    fetchMock.mockImplementation(down)
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { unmount } = renderHook(() => useBackendWake('https://api.test'))
    await flush(1500)
    const calls = fetchMock.mock.calls.length
    unmount()
    await flush(120_000)
    expect(fetchMock).toHaveBeenCalledTimes(calls)
    expect(errorSpy).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })
})
