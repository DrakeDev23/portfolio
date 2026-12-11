import { usePortfolioData } from '../context/PortfolioContext'

export function Skeleton({ className = '', style }) {
  return (
    <div
      aria-hidden="true"
      style={style}
      className={`rounded-md bg-white/[0.06] motion-safe:animate-pulse ${className}`}
    />
  )
}

/** Wraps skeleton placeholders with an accessible, announced loading message. */
export function SectionLoading({ label, children }) {
  const ctx = usePortfolioData()
  const waking = Boolean(ctx?.backend?.waking)

  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {children}
      {waking && (
        <p className="mt-6 text-center font-mono text-xs text-gray-500">
          Waking up the server. This can take up to a minute on the free tier.
        </p>
      )}
    </div>
  )
}

export function SectionError({ title, message, onRetry, className = '' }) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center ${className}`}
      style={{
        background: 'rgba(122,51,255,0.04)',
        border: '1px solid rgba(122,51,255,0.12)',
      }}
    >
      <p className="text-sm font-medium text-gray-200">{title}</p>
      {message && <p className="mt-1.5 max-w-md text-xs text-gray-400">{message}</p>}
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 rounded-md border border-[#a855f7]/60 bg-[#a855f7]/10 px-4 py-2 font-mono text-xs text-purple-200 transition-colors hover:bg-[#a855f7]/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a855f7] sm:text-sm"
      >
        Retry
      </button>
    </div>
  )
}

export function ProjectsSkeleton() {
  return (
    <>
      <div className="mb-8 flex gap-6 border-b border-white/5 pb-3" aria-hidden="true">
        {[64, 96, 120, 80].map((w) => (
          <Skeleton key={w} className="h-4" style={{ width: w }} />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.02]"
          >
            <Skeleton className="h-[180px] w-full rounded-none" />
            <div className="space-y-3 p-4">
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

export function EventsSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex min-h-[400px] items-center justify-center gap-5 overflow-hidden rounded-2xl p-6"
      style={{
        background: 'rgba(122,51,255,0.04)',
        border: '1px solid rgba(122,51,255,0.12)',
      }}
    >
      <Skeleton className="hidden h-[300px] w-[240px] shrink-0 md:block" />
      <Skeleton className="h-[340px] w-full max-w-[320px] shrink-0" />
      <Skeleton className="hidden h-[300px] w-[240px] shrink-0 md:block" />
    </div>
  )
}

export function GitHubSkeleton() {
  return <Skeleton className="h-[120px] w-full" />
}
