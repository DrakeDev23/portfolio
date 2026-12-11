import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import './styles/animations.css'
import Navbar from './components/Navbar'
import Hero from './components/Hero'
import About from './components/About'
import Experience from './components/Experience'
import Skills from './components/Skills'
import Projects from './components/Projects'
import Events from './components/Events'
import Contact from './components/Contact'
import Footer from './components/Footer'
import Chatbot from './components/Chatbot'
import LoadingScreen from './components/LoadingScreen'
import { PortfolioProvider } from './context/PortfolioContext'
import { API, portfolioApi } from './api/portfolioApi'
import { useBackendWake } from './hooks/useBackendWake'
import { useBackendResource } from './hooks/useBackendResource'

const INTRO_KEY = 'portfolio_initialized_v6'
// v7: v6 could hold the offline fallback saved as if it were real server data.
const DATA_KEY = 'portfolio_data_v7'
const BOOTSTRAP_TIMEOUT_MS = 20_000

async function fetchPortfolioData({ signal }) {
  const d = await portfolioApi.bootstrap({ signal })
  if (!d || typeof d !== 'object') throw new Error('Invalid bootstrap response')
  return {
    profile: d.profile,
    projects: d.projects,
    skills: d.skills,
    events: d.events,
    experience: d.experience,
    certifications: d.certifications,
    health: { status: d.status, database: d.database },
  }
}

function readCachedData() {
  try {
    const saved = sessionStorage.getItem(DATA_KEY)
    return saved ? JSON.parse(saved) : null
  } catch {
    return null
  }
}

function Portfolio() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: '#090514' }}>
      <Navbar />
      <main>
        <Hero />
        <About />
        <Experience />
        <Skills />
        <Projects />
        <Events />
        <Contact />
      </main>
      <Footer />
      <Chatbot />
    </div>
  )
}

export default function App() {
  const [introDone, setIntroDone] = useState(() => sessionStorage.getItem(INTRO_KEY) === 'true')
  const [cached] = useState(readCachedData)

  // One wake-up probe and one bootstrap request for the whole page. The intro
  // only decorates the wait; the portfolio does not depend on it.
  const wake = useBackendWake(API)
  const awake = wake.status === 'ready'
  const bootstrap = useBackendResource(fetchPortfolioData, {
    enabled: awake,
    initialData: cached,
    timeoutMs: BOOTSTRAP_TIMEOUT_MS,
  })

  useEffect(() => {
    if (bootstrap.status !== 'success' || bootstrap.data === cached) return
    try {
      sessionStorage.setItem(DATA_KEY, JSON.stringify(bootstrap.data))
    } catch {
      // storage unavailable or full: the data simply is not cached
    }
  }, [bootstrap.status, bootstrap.data, cached])

  const handleIntroDone = () => {
    try {
      sessionStorage.setItem(INTRO_KEY, 'true')
    } catch {
      // ignore: the intro just plays again next visit
    }
    setIntroDone(true)
  }

  const backend = {
    awake,
    waking: wake.status === 'waking',
    wakeFailed: wake.status === 'failed',
    retryWake: wake.retry,
  }

  return (
    <PortfolioProvider
      portfolioData={bootstrap.data}
      backend={backend}
      bootstrap={bootstrap}
    >
      <AnimatePresence mode="wait">
        {!introDone ? (
          <LoadingScreen
            key="boot"
            status={wake.status}
            attempts={wake.attempts}
            elapsed={wake.elapsed}
            onDone={handleIntroDone}
          />
        ) : (
          <motion.div
            key="portfolio"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          >
            <Portfolio />
          </motion.div>
        )}
      </AnimatePresence>
    </PortfolioProvider>
  )
}
