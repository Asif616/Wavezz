import { useEffect, useState } from 'react'
import { ArrowUpRight, Clock3, Search } from 'lucide-react'
import type { HomeSection } from '@shared/types'
import { usePlayerStore } from '../store/playerStore'
import { useUiStore } from '../store/uiStore'
import { friendlyMessage } from '../lib/errors'
import { TrackCard } from '../components/TrackCard'
import { ShelfSkeleton } from '../components/Skeletons'
import { ErrorState } from '../components/EmptyState'

let homeCache: { at: number; sections: HomeSection[] } | null = null
const HOME_TTL = 5 * 60 * 1000

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 5) return 'Still up?'
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function HomeView() {
  const openSearch = useUiStore((s) => s.openSearch)
  const recent = usePlayerStore((s) => s.recent)
  const playRelated = usePlayerStore((s) => s.playRelated)

  const [sections, setSections] = useState<HomeSection[]>(() =>
    homeCache && Date.now() - homeCache.at < HOME_TTL ? homeCache.sections : []
  )
  const [loading, setLoading] = useState(sections.length === 0)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (homeCache && Date.now() - homeCache.at < HOME_TTL && reloadKey === 0) {
      setSections(homeCache.sections)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    window.wavezz
      .home()
      .then((result) => {
        if (cancelled) return
        homeCache = { at: Date.now(), sections: result }
        setSections(result)
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        setError(friendlyMessage(err))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const today = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())

  return (
    <div className="mx-auto w-full max-w-[1480px] px-7 pb-14 pt-8 lg:px-9">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="animate-in">
          <p className="mb-2 flex items-center gap-2 text-[10.5px] font-medium uppercase tracking-[0.18em] text-white/30">
            <Clock3 size={11} /> {today}
          </p>
          <h1 className="font-display text-[34px] font-semibold leading-none tracking-[-0.02em] text-white">
            {greeting()}
          </h1>
        </div>

        <button
          onClick={() => openSearch()}
          className="group flex h-11 w-full max-w-[360px] items-center gap-2.5 rounded-xl border border-white/[0.075] bg-white/[0.03] px-3.5 text-left text-[12.5px] text-white/35 transition-colors hover:border-white/15 hover:bg-white/[0.055] hover:text-white/55"
        >
          <Search size={15} />
          <span className="flex-1">Search songs, artists, albums…</span>
          <kbd className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[9px] font-medium text-white/30">
            Ctrl K
          </kbd>
        </button>
      </div>

      {recent.length > 0 && (
        <section className="mt-9 animate-in">
          <div className="mb-3.5 flex items-center justify-between">
            <h2 className="font-display text-[17px] font-semibold tracking-tight text-white/85">Jump back in</h2>
            <button
              onClick={() => openSearch()}
              className="flex items-center gap-1 text-[11px] text-white/30 transition-colors hover:text-primary"
            >
              Find more <ArrowUpRight size={12} />
            </button>
          </div>
          <div className="grid grid-cols-5 items-start gap-3">
            {recent.slice(0, 5).map((track, index) => (
              <TrackCard
                key={track.id}
                track={track}
                list={recent.slice(0, 5)}
                index={index}
                width="w-full min-w-0"
                onPlay={() => playRelated(track)}
              />
            ))}
          </div>
        </section>
      )}

      <div className="mt-10 space-y-10">
        {loading && (
          <>
            <ShelfSkeleton />
            <ShelfSkeleton />
          </>
        )}

        {!loading && error && (
          <div className="panel">
            <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
          </div>
        )}

        {!loading &&
          !error &&
          sections.map((section, sectionIndex) => (
            <section key={`${section.title}-${sectionIndex}`} className="animate-in" style={{ animationDelay: `${Math.min(sectionIndex * 55, 260)}ms` }}>
              <div className="mb-3.5 flex items-baseline justify-between gap-4">
                <h2 className="font-display text-[17px] font-semibold tracking-tight text-white/85">{section.title}</h2>
                <span className="text-[10.5px] text-white/22">{section.items.length} tracks</span>
              </div>
              <div className="shelf-scroll -mx-1 px-1">
                {section.items.map((track, index) => (
                  <TrackCard key={`${track.id}-${index}`} track={track} list={section.items} index={index} />
                ))}
              </div>
            </section>
          ))}

        {!loading && !error && sections.length === 0 && (
          <div className="panel">
            <ErrorState
              message="Could not load any shelves right now."
              onRetry={() => setReloadKey((k) => k + 1)}
            />
          </div>
        )}
      </div>
    </div>
  )
}
