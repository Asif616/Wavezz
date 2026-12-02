export function TrackListSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <div className="space-y-1.5">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl px-3 py-2">
          <div className="skeleton h-3 w-4 rounded" />
          <div className="skeleton h-10 w-10 rounded-lg" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3 rounded" style={{ width: `${40 + ((i * 13) % 35)}%` }} />
            <div className="skeleton h-2.5 w-24 rounded" />
          </div>
          <div className="skeleton h-2.5 w-8 rounded" />
        </div>
      ))}
    </div>
  )
}

export function ShelfSkeleton({ cards = 7 }: { cards?: number }) {
  return (
    <div className="space-y-3">
      <div className="skeleton h-5 w-44 rounded" />
      <div className="flex gap-3 overflow-hidden">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="w-[148px] shrink-0 space-y-2.5">
            <div className="skeleton aspect-square w-full rounded-xl" />
            <div className="skeleton h-3 w-4/5 rounded" />
            <div className="skeleton h-2.5 w-2/3 rounded" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function GridSkeleton({ cards = 10 }: { cards?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className="space-y-2.5">
          <div className="skeleton aspect-square w-full rounded-xl" />
          <div className="skeleton h-3 w-4/5 rounded" />
          <div className="skeleton h-2.5 w-1/2 rounded" />
        </div>
      ))}
    </div>
  )
}
