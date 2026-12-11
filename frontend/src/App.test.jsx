import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { PROJECTS_DATA } from './constants/projectsData'
import { EVENTS_DATA } from './constants/eventsData'

const INTRO_KEY = 'portfolio_initialized_v6'
const DATA_KEY = 'portfolio_data_v7'

const BOOTSTRAP = {
  status: 'online',
  database: 'connected',
  profile: {},
  projects: PROJECTS_DATA,
  skills: null,
  events: EVENTS_DATA,
  experience: [],
  certifications: [],
}
const GITHUB = {
  total: 3,
  weeks: [{ days: [{ date: '2026-01-04', count: 3, level: 2 }] }],
}

const json = (body, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })

/**
 * Routes mocked backend responses by path. Each route is a function so tests
 * can change behaviour over time (cold start, outage, recovery).
 */
function mockBackend(routes) {
  const fetchMock = vi.fn((url) => {
    const path = new URL(url, 'http://x').pathname
    const handler = routes[path]
    if (!handler) return Promise.reject(new TypeError(`unmocked ${path}`))
    return handler()
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const callsTo = (fetchMock, path) =>
  fetchMock.mock.calls.filter(([url]) => new URL(url, 'http://x').pathname === path).length

// React batches state updates made inside a single act() scope until it exits,
// so advance time in small steps to let renders and effects run in between.
const flush = async (ms = 0) => {
  let left = ms
  do {
    const step = Math.min(left, 250)
    await act(() => vi.advanceTimersByTimeAsync(step))
    left -= step
  } while (left > 0)
}
const projectsSection = () => document.getElementById('projects')
const eventsSection = () => document.getElementById('events')

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  sessionStorage.setItem(INTRO_KEY, 'true')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('cold-start experience', () => {
  it('plays every intro scene before handing over, even when the server is already up', async () => {
    sessionStorage.clear()
    mockBackend({
      '/health': () => json({}),
      '/api/bootstrap': () => json(BOOTSTRAP),
      '/api/github/contributions': () => json(GITHUB),
    })
    render(<App />)

    await flush(6000)
    expect(screen.getByRole('status')).toHaveTextContent(/loading portfolio/i)
    expect(screen.queryByText('Capture the flag Player')).not.toBeInTheDocument()

    await flush(11_000)
    expect(document.getElementById('projects')).not.toBeInTheDocument()
    expect(screen.getByText('Capture the flag Player')).toBeInTheDocument()

    await flush(3500)
    expect(document.getElementById('projects')).toBeInTheDocument()
    expect(within(projectsSection()).getByText(PROJECTS_DATA[0].title)).toBeInTheDocument()
    expect(sessionStorage.getItem(INTRO_KEY)).toBe('true')
  })

  it('keeps looping the intro while the server is waking, then gives up after the wake timeout', async () => {
    sessionStorage.clear()
    mockBackend({ '/health': () => json({}, 503) })
    render(<App />)

    await flush(60_000)
    expect(document.getElementById('projects')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/loading portfolio/i)

    await flush(40_000)
    expect(document.getElementById('projects')).toBeInTheDocument()
    expect(within(projectsSection()).getByRole('alert')).toBeInTheDocument()
  })

  it('hands over as soon as the server wakes during the looping intro', async () => {
    sessionStorage.clear()
    let up = false
    mockBackend({
      '/health': () => json({}, up ? 200 : 503),
      '/api/bootstrap': () => json(BOOTSTRAP),
      '/api/github/contributions': () => json(GITHUB),
    })
    render(<App />)
    await flush(30_000)
    expect(document.getElementById('projects')).not.toBeInTheDocument()

    up = true
    await flush(12_000)
    expect(document.getElementById('projects')).toBeInTheDocument()
    expect(within(projectsSection()).getByText(PROJECTS_DATA[0].title)).toBeInTheDocument()
  })

  it('renders static content immediately and shows skeletons while the server wakes', async () => {
    mockBackend({ '/health': () => json({}, 503) })
    render(<App />)
    await flush()

    expect(screen.getByRole('heading', { name: /featured projects/i })).toBeInTheDocument()
    expect(document.getElementById('contact')).toBeInTheDocument()

    expect(within(projectsSection()).getByRole('status')).toHaveAttribute('aria-busy', 'true')
    expect(within(eventsSection()).getByRole('status')).toHaveAttribute('aria-busy', 'true')
    expect(within(projectsSection()).getByText(/waking up the server/i)).toBeInTheDocument()
    expect(within(projectsSection()).queryByText(PROJECTS_DATA[0].title)).not.toBeInTheDocument()
  })

  it('replaces skeletons with real data once the server is up, with one request per endpoint', async () => {
    let up = false
    const fetchMock = mockBackend({
      '/health': () => json({}, up ? 200 : 503),
      '/api/bootstrap': () => json(BOOTSTRAP),
      '/api/github/contributions': () => json(GITHUB),
    })
    render(<App />)
    await flush(3500)
    expect(callsTo(fetchMock, '/api/bootstrap')).toBe(0)
    expect(callsTo(fetchMock, '/api/github/contributions')).toBe(0)

    up = true
    await flush(10_000)

    expect(within(projectsSection()).getByText(PROJECTS_DATA[0].title)).toBeInTheDocument()
    expect(within(projectsSection()).queryByRole('status')).not.toBeInTheDocument()
    expect(within(eventsSection()).queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByText(/contributions in the last year/i)).toBeInTheDocument()

    await flush(60_000)
    expect(callsTo(fetchMock, '/api/bootstrap')).toBe(1)
    expect(callsTo(fetchMock, '/api/github/contributions')).toBe(1)
    expect(JSON.parse(sessionStorage.getItem(DATA_KEY)).projects).toHaveLength(PROJECTS_DATA.length)
  })

  it('shows an error with Retry when the server never wakes, then recovers', async () => {
    let up = false
    const fetchMock = mockBackend({
      '/health': () => json({}, up ? 200 : 503),
      '/api/bootstrap': () => json(BOOTSTRAP),
      '/api/github/contributions': () => json(GITHUB),
    })
    render(<App />)
    await flush(91_000)

    expect(within(projectsSection()).getByRole('alert')).toHaveTextContent(/couldn't be loaded/i)
    expect(within(eventsSection()).getByRole('alert')).toBeInTheDocument()
    expect(within(projectsSection()).queryByRole('status')).not.toBeInTheDocument()
    expect(document.getElementById('contact')).toBeInTheDocument()

    const pings = callsTo(fetchMock, '/health')
    await flush(60_000)
    expect(callsTo(fetchMock, '/health')).toBe(pings)

    up = true
    fireEvent.click(within(projectsSection()).getByRole('button', { name: 'Retry' }))
    await flush(1000)

    expect(within(projectsSection()).getByText(PROJECTS_DATA[0].title)).toBeInTheDocument()
    expect(within(eventsSection()).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps unrelated sections working when one request fails', async () => {
    mockBackend({
      '/health': () => json({}),
      '/api/bootstrap': () => json(BOOTSTRAP),
      '/api/github/contributions': () => json({}, 404),
    })
    render(<App />)
    await flush(1000)

    expect(within(projectsSection()).getByText(PROJECTS_DATA[0].title)).toBeInTheDocument()
    expect(screen.getByText(/github profile could not be found/i)).toBeInTheDocument()
  })

  it('retries only the failed section and recovers', async () => {
    let githubOk = false
    const fetchMock = mockBackend({
      '/health': () => json({}),
      '/api/bootstrap': () => json(BOOTSTRAP),
      '/api/github/contributions': () => (githubOk ? json(GITHUB) : json({}, 404)),
    })
    render(<App />)
    await flush(1000)

    githubOk = true
    const alert = screen.getByText(/github profile could not be found/i).closest('[role="alert"]')
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
    await flush(100)

    expect(screen.getByText(/contributions in the last year/i)).toBeInTheDocument()
    expect(callsTo(fetchMock, '/api/bootstrap')).toBe(1)
    expect(callsTo(fetchMock, '/health')).toBe(1)
  })

  it('retries the bootstrap with backoff, then shows an error and recovers on Retry', async () => {
    let bootstrapOk = false
    const fetchMock = mockBackend({
      '/health': () => json({}),
      '/api/bootstrap': () => (bootstrapOk ? json(BOOTSTRAP) : json({}, 500)),
      '/api/github/contributions': () => json(GITHUB),
    })
    render(<App />)
    await flush(30_000)

    expect(callsTo(fetchMock, '/api/bootstrap')).toBe(4)
    expect(within(projectsSection()).getByRole('alert')).toBeInTheDocument()
    expect(within(eventsSection()).getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText(/contributions in the last year/i)).toBeInTheDocument()

    bootstrapOk = true
    fireEvent.click(within(eventsSection()).getByRole('button', { name: 'Retry' }))
    await flush(100)

    expect(within(projectsSection()).getByText(PROJECTS_DATA[0].title)).toBeInTheDocument()
    expect(within(eventsSection()).queryByRole('alert')).not.toBeInTheDocument()
    expect(callsTo(fetchMock, '/api/bootstrap')).toBe(5)
  })

  it('uses session-cached data without refetching the bootstrap', async () => {
    sessionStorage.setItem(DATA_KEY, JSON.stringify(BOOTSTRAP))
    const fetchMock = mockBackend({
      '/health': () => json({}, 503),
      '/api/bootstrap': () => json(BOOTSTRAP),
      '/api/github/contributions': () => json(GITHUB),
    })
    render(<App />)
    await flush(30_000)

    expect(within(projectsSection()).getByText(PROJECTS_DATA[0].title)).toBeInTheDocument()
    expect(callsTo(fetchMock, '/api/bootstrap')).toBe(0)
  })

  it('does not request anything after unmount', async () => {
    const fetchMock = mockBackend({ '/health': () => json({}, 503) })
    const { unmount } = render(<App />)
    await flush(2000)
    unmount()
    const calls = fetchMock.mock.calls.length
    await flush(120_000)
    expect(fetchMock).toHaveBeenCalledTimes(calls)
  })
})
