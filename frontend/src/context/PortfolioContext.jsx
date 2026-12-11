import { createContext, useContext, useState, useRef, useCallback } from 'react'

export const PortfolioContext = createContext(null)

export function usePortfolioData() {
  return useContext(PortfolioContext)
}

const noop = () => {}

/**
 * Maps a backend resource ({ status, retry }) to what a section should render:
 * 'loading' (skeleton), 'error' (message + Retry) or 'ready'.
 *
 * Loaded data always wins. Otherwise a wake-up that gave up is an error for
 * every section, and Retry restarts the wake-up instead of the resource.
 */
export function useBackendSection(resource) {
  const ctx = useContext(PortfolioContext)
  const backend = ctx?.backend

  if (resource?.status === 'success') return { status: 'ready', waking: false, retry: noop }
  if (backend?.wakeFailed) return { status: 'error', waking: false, retry: backend.retryWake }
  if (resource?.status === 'error') return { status: 'error', waking: false, retry: resource.retry }
  return { status: 'loading', waking: Boolean(backend?.waking), retry: noop }
}

export function PortfolioProvider({ portfolioData, backend, bootstrap, children }) {
  const [activeEventIndex, setActiveEventIndex] = useState(0)
  const [isEventModalOpen, setIsEventModalOpen] = useState(false)
  const closeEventModalRef = useRef(null)
  const centerCarouselRef = useRef(null)

  const closeEventModal = useCallback(() => {
    try {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = ''
      }
    } catch (_) {}

    if (closeEventModalRef.current) {
      closeEventModalRef.current()
    }
    setIsEventModalOpen(false)
  }, [])

  const centerCarouselOnActive = useCallback(() => {
    if (centerCarouselRef.current) {
      centerCarouselRef.current()
    }
  }, [])

  const value = {
    ...portfolioData,
    data: portfolioData,
    backend,
    bootstrap,
    activeEventIndex,
    setActiveEventIndex,
    isEventModalOpen,
    setIsEventModalOpen,
    closeEventModal,
    closeEventModalRef,
    centerCarouselRef,
    centerCarouselOnActive,
  }

  return (
    <PortfolioContext.Provider value={value}>
      {children}
    </PortfolioContext.Provider>
  )
}
