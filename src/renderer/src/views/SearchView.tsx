import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Disc3, Film, History, LayoutGrid, Music2, Search, Sparkles, Users, X } from 'lucide-react'
import type { SearchCategory, SearchResults, Track } from '@shared/types'
import { useUiStore } from '../store/uiStore'
import { usePlayerStore } from '../store/playerStore'
import { friendlyMessage } from '../lib/errors'
import { TrackRow } from '../components/TrackRow'
import { AlbumCard } from '../components/AlbumCard'
import { ArtistCard } from '../components/ArtistCard'
import { EmptyState, ErrorState } from '../components/EmptyState'
import { GridSkeleton, TrackListSkeleton } from '../components/Skeletons'
import { Spinner } from '../components/Spinner'
import { cn } from '../lib/format'

type Tab = 'all' | SearchCategory

const CATEGORIES = [
  { key: 'songs', label: 'Songs', icon: Music2 },
  { key: 'videos', label: 'Videos', icon: Film },
  { key: 'albums', label: 'Albums', icon: Disc3 },
  { key: 'artists', label: 'Artists', icon: Users }
] as const
const FILTERS = [{ key: 'all', label: 'All', icon: LayoutGrid }, ...CATEGORIES] as const

const searchCache = new Map<string, { at: number; value: SearchResults }>()
const SEARCH_TTL = 5 * 60 * 1000
const SUGGESTIONS = ['The Weeknd', 'Lo-fi beats', 'Taylor Swift', 'Chill hits', 'Bollywood', 'Phonk']

function mergeTracks(results: SearchResults | null): Track[] {
  if (!results) return []
  const { songs, videos } = results
  const seen = new Set<string>()
  const merged: Track[] = []
  for (let i = 0; i < Math.max(songs.length, videos.length); i++) {
    for (const track of [songs[i], videos[i]]) {
      if (!track || seen.has(track.id)) continue
      seen.add(track.id)
      merged.push(track)
    }
  }
  return merged
}

function PlayableResults({ tracks }: { tracks: Track[] }) {
  const playRelated = usePlayerStore((s) => s.playRelated)
  return (
    <div className="panel px-1.5 py-2">
      {tracks.map((track, index) => (
        <TrackRow key={track.id} track={track} index={index} onPlay={() => playRelated(track)} />
      ))}
    </div>
  )
}

function ResultList({ category, results, preview = false }: {
  category: SearchCategory
  results: SearchResults
  preview?: boolean
}) {
  const limit = preview ? 4 : undefined
  if (category === 'songs' || category === 'videos') {
    return <PlayableResults tracks={results[category]} />
  }
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
      {category === 'albums'
        ? results.albums.slice(0, limit).map((album) => <AlbumCard key={album.id} album={album} />)
        : results.artists.slice(0, limit).map((artist) => <ArtistCard key={artist.id} artist={artist} />)}
    </div>
  )
}

export function SearchView() {
  const view = useUiStore((s) => s.view)
  const openSearch = useUiStore((s) => s.openSearch)
  const recentSearches = useUiStore((s) => s.recentSearches)
  const addRecentSearch = useUiStore((s) => s.addRecentSearch)
  const removeRecentSearch = useUiStore((s) => s.removeRecentSearch)
  const setSearchQuery = useUiStore((s) => s.setSearchQuery)

  const initialQuery = view.name === 'search' ? (view.query ?? '') : ''
  const focusKey = view.name === 'search' ? view.focusKey : undefined

  const [query, setQuery] = useState(initialQuery)
  const [tab, setTab] = useState<Tab>('all')
  const [results, setResults] = useState<SearchResults | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [manualKey, setManualKey] = useState(0)

  const inputRef = useRef<HTMLInputElement>(null)
  const filtersRef = useRef<HTMLDivElement>(null)
  const seqRef = useRef(0)
  const immediateRef = useRef(false)

  useEffect(() => {
    if (view.name !== 'search') return
    setTab('all')
    if (view.query && view.query !== query) setQuery(view.query)
    const timer = setTimeout(() => inputRef.current?.focus(), 30)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, view.name])

  useEffect(() => {
    const q = query.trim()
    const seq = ++seqRef.current
    const delay = immediateRef.current ? 0 : 380
    immediateRef.current = false

    if (q.length < 2) {
      setTab('all')
      setResults(null)
      setLoading(false)
      setError(null)
      return
    }

    const cached = searchCache.get(q.toLowerCase())
    if (cached && Date.now() - cached.at < SEARCH_TTL) {
      setResults(cached.value)
      setLoading(false)
      setError(null)
      return
    }

    setLoading(true)
    setResults(null)
    setError(null)

    const timer = setTimeout(async () => {
      try {
        const value = await window.wavezz.search(q)
        if (seqRef.current !== seq) return
        if (!value.unavailable?.length) searchCache.set(q.toLowerCase(), { at: Date.now(), value })
        setResults(value)
        setLoading(false)
      } catch (err) {
        if (seqRef.current !== seq) return
        setError(friendlyMessage(err))
        setLoading(false)
      }
    }, delay)

    return () => { clearTimeout(timer); seqRef.current += 1 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, manualKey])

  const runSearch = (value: string): void => {
    setQuery(value)
    if (value.trim().length < 2) return
    addRecentSearch(value)
    immediateRef.current = true
    setManualKey((k) => k + 1)
  }

  const combined = useMemo(() => mergeTracks(results), [results])
  const counts = {
    all: combined.length + (results?.albums.length ?? 0) + (results?.artists.length ?? 0),
    songs: results?.songs.length ?? 0,
    videos: results?.videos.length ?? 0,
    albums: results?.albums.length ?? 0,
    artists: results?.artists.length ?? 0
  }

  const showTabs = query.trim().length >= 2
  const selected = CATEGORIES.find(({ key }) => key === tab)
  const seeAll = (category: SearchCategory): void => {
    setTab(category)
    const filters = filtersRef.current
    filters?.closest('.app-scroll')?.scrollTo({ top: 0 })
    filters?.querySelector<HTMLButtonElement>(`[data-search-filter="${category}"]`)?.focus({ preventScroll: true })
  }

  return (
    <div className="mx-auto w-full max-w-[1480px] px-7 pb-14 pt-8 lg:px-9">
      <header className="animate-in">
        <p className="mb-2 text-[10.5px] font-medium uppercase tracking-[0.18em] text-white/30">Discover</p>
        <h1 className="font-display text-[34px] font-semibold leading-none tracking-[-0.02em] text-white">Search</h1>
      </header>

      <div className="relative mt-7 animate-in">
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/30" />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setSearchQuery(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') runSearch(query)
          }}
          placeholder="What do you want to listen to?"
          aria-label="Search music"
          spellCheck={false}
          data-testid="search-input"
          className="h-[54px] w-full rounded-2xl border border-white/[0.075] bg-white/[0.035] pl-12 pr-36 text-[14px] text-white/90 outline-none transition-colors placeholder:text-white/28 focus:border-primary/40 focus:bg-white/[0.05]"
        />
        <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-2">
          {loading && <Spinner size={15} className="text-white/35" />}
          {query && (
            <button
              onClick={() => {
                setQuery('')
                setSearchQuery('')
                inputRef.current?.focus()
              }}
              className="icon-btn h-7 w-7"
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
          <button onClick={() => runSearch(query)} className="btn-primary h-9 px-3.5 py-0 text-[11.5px]">
            Search
          </button>
        </div>
      </div>

      {showTabs && (
        <div ref={filtersRef} role="group" aria-label="Search filters" className="mt-6 flex flex-wrap items-center gap-1.5">
          {FILTERS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              data-search-filter={key}
              aria-pressed={tab === key}
              className={cn(
                'flex min-h-8 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-medium transition-colors',
                tab === key
                  ? 'bg-primary text-[#171320]'
                  : 'bg-white/[0.035] text-white/50 hover:bg-white/[0.07] hover:text-white/80'
              )}
            >
              <Icon size={14} aria-hidden="true" />
              {label}
              {!loading && results && (key === 'all' || !results.unavailable?.includes(key)) && (
                <span className={cn('text-[9.5px]', tab === key ? 'text-black/55' : 'text-white/45')}>
                  {counts[key]}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      <div className="mt-6">
        {query.trim().length === 0 && (
          <div className="animate-in">
            {recentSearches.length > 0 && (
              <div className="mb-8">
                <h2 className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">
                  <History size={14} className="text-primary/70" aria-hidden="true" /> Recent searches
                </h2>
                <div className="flex flex-wrap gap-2">
                  {recentSearches.map((item, index) => (
                    <div key={item} className="flex min-w-0 max-w-full items-center rounded-full border border-white/[0.08] bg-white/[0.035] text-xs text-white/65">
                      <button onClick={() => runSearch(item)} className="min-w-0 truncate rounded-l-full py-2 pl-3 pr-1 hover:text-white" title={item}>
                        {item}
                      </button>
                      <button type="button" className="icon-btn mr-1 h-7 w-7 shrink-0"
                        aria-label={`Remove recent search: ${item}`} title="Remove from recent searches"
                        onClick={(event) => {
                          if (event.detail === 0) {
                            const chips = event.currentTarget.parentElement?.parentElement?.querySelectorAll<HTMLButtonElement>('button[aria-label]')
                            const next = chips?.[index + 1] ?? chips?.[index - 1]
                            ;(next ?? inputRef.current)?.focus()
                          }
                          removeRecentSearch(item)
                        }}>
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="mb-3 flex items-center gap-2">
              <Sparkles size={13} className="text-primary/70" />
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/28">Try searching for</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((item) => (
                <button key={item} onClick={() => runSearch(item)} className="chip">
                  {item}
                </button>
              ))}
            </div>
            <div className="mt-12 grid gap-3 md:grid-cols-3">
              {[
                { icon: Disc3, title: 'Full albums', text: 'Open an album and play it start to finish.' },
                { icon: Users, title: 'Artists', text: 'Jump into an artist and stream their top songs.' },
                { icon: Film, title: 'Videos', text: 'Find music videos and play their audio.' }
              ].map((item) => (
                <div key={item.title} className="panel p-4">
                  <item.icon size={17} className="text-primary/75" />
                  <p className="mt-3 text-[12.5px] font-medium text-white/80">{item.title}</p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-white/35">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {query.trim().length === 1 && (
          <EmptyState title="Keep typing…" description="Enter at least two characters to search." />
        )}

        {loading && query.trim().length >= 2 && (
          <div className="animate-fade">
            {tab === 'albums' || tab === 'artists' ? <GridSkeleton /> : <TrackListSkeleton />}
          </div>
        )}

        {!loading && error && <ErrorState message={error} onRetry={() => runSearch(query)} />}

        {!loading && !error && results && !counts.all && !results.unavailable?.length && (
          <EmptyState
            icon={<Search size={24} />}
            title={`No results for “${query.trim()}”`}
            description="Try a different spelling, or search for an artist or album instead."
          />
        )}

        {!loading && !error && results && Boolean(counts.all || results.unavailable?.length) && (
          <div className="space-y-8 animate-fade">
            {tab === 'all' ? (
              <>
                {results.unavailable?.length ? (
                  <div className="panel flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                    <p role="status" className="text-xs text-white/65">Some categories couldn’t load.</p>
                    <button onClick={() => runSearch(query)} className="btn-ghost px-3 py-1.5 text-xs">Try again</button>
                  </div>
                ) : null}
                {combined.length > 0 && (
                  <section aria-label="Top results">
                    <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-semibold">
                      <Music2 size={17} className="text-primary" aria-hidden="true" /> Top results
                    </h2>
                    <PlayableResults tracks={combined} />
                  </section>
                )}
                {CATEGORIES.filter(({ key }) => (key === 'albums' || key === 'artists') && counts[key] > 0).map(({ key, label, icon: Icon }) => (
                  <section key={key} aria-label={`${label} results`} className="min-w-0">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
                        <Icon size={17} className="text-primary" aria-hidden="true" /> {label}
                      </h2>
                      {counts[key] > 4 && (
                        <button onClick={() => seeAll(key)} aria-label={`See all ${label.toLowerCase()}`}
                          className="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs text-white/60 transition-colors hover:bg-white/5 hover:text-primary">
                          See all <ArrowUpRight size={13} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <ResultList category={key} results={results} preview />
                  </section>
                ))}
              </>
            ) : results.unavailable?.includes(tab) ? (
              <ErrorState message={`Couldn’t load ${selected?.label.toLowerCase()}.`} onRetry={() => runSearch(query)} />
            ) : !counts[tab] ? (
              <EmptyState title={`No ${selected?.label.toLowerCase()} found`} description="Try another filter or change your search." />
            ) : (
              <section aria-label={`${selected?.label} results`}>
                <ResultList category={tab} results={results} />
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
