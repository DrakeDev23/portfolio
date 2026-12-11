import { useCallback, useEffect, useRef, useState } from 'react'

const DEFAULTS = {
  retries: 3,
  baseDelayMs: 1000,
  maxDelayMs: 8000,
  timeoutMs: 15_000,
}

// 4xx responses will not change on their own (404, 429, ...), so only network
// errors, timeouts and 5xx responses are worth another automatic attempt.
export function isRetryableError(error) {
  const status = error?.status
  return typeof status !== 'number' || status >= 500
}

export function backoffDelay(attempt, baseDelayMs, maxDelayMs) {
  return Math.min(maxDelayMs, baseDelayMs * 2 ** attempt)
}

/**
 * Loads one backend resource with bounded retries and exponential backoff.
 *
 * - Nothing runs until `enabled` is true (e.g. once the backend has woken up).
 * - At most one request is in flight; a manual `retry()` while loading is ignored.
 * - In-flight requests and pending timers are cancelled on unmount, so no state
 *   is updated afterwards.
 * - After `retries` failed retries the status becomes 'error' and stays there
 *   until `retry()` is called.
 *
 * `fetcher` receives `{ signal }` and should pass it to `fetch`.
 */
export function useBackendResource(fetcher, options = {}) {
  const { enabled = true, initialData = null, isRetryable = isRetryableError } = options
  const { retries, baseDelayMs, maxDelayMs, timeoutMs } = { ...DEFAULTS, ...options }

  const [state, setState] = useState(() =>
    initialData != null
      ? { status: 'success', data: initialData, error: null }
      : { status: 'idle', data: null, error: null },
  )
  const [runId, setRunId] = useState(0)

  const fetcherRef = useRef(fetcher)
  const isRetryableRef = useRef(isRetryable)
  const statusRef = useRef(state.status)
  useEffect(() => {
    fetcherRef.current = fetcher
    isRetryableRef.current = isRetryable
    statusRef.current = state.status
  })

  const settled = state.status === 'success'

  useEffect(() => {
    if (!enabled || settled) return undefined

    let cancelled = false
    let retryTimer = null
    let controller = null

    setState({ status: 'loading', data: null, error: null })

    const attempt = async (n) => {
      controller = new AbortController()
      const current = controller
      const timeout = setTimeout(() => current.abort(), timeoutMs)
      try {
        const data = await fetcherRef.current({ signal: current.signal })
        if (cancelled) return
        setState({ status: 'success', data, error: null })
      } catch (error) {
        if (cancelled) return
        if (n < retries && isRetryableRef.current(error)) {
          retryTimer = setTimeout(() => attempt(n + 1), backoffDelay(n, baseDelayMs, maxDelayMs))
          return
        }
        setState({ status: 'error', data: null, error })
      } finally {
        clearTimeout(timeout)
      }
    }

    attempt(0)

    return () => {
      cancelled = true
      clearTimeout(retryTimer)
      controller?.abort()
    }
  }, [enabled, settled, runId, retries, baseDelayMs, maxDelayMs, timeoutMs])

  const retry = useCallback(() => {
    if (statusRef.current === 'loading') return
    setRunId((id) => id + 1)
  }, [])

  return { ...state, retry }
}
