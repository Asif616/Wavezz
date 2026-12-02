import type { ArtistSummary } from '@shared/types'
import { useUiStore } from '../store/uiStore'
import { Artwork } from './Artwork'

export function ArtistCard({ artist }: { artist: ArtistSummary }) {
  const go = useUiStore((s) => s.go)

  return (
    <button onClick={() => go({ name: 'artist', id: artist.id })} className="group min-w-0 text-left">
      <div className="relative aspect-square overflow-hidden rounded-full bg-white/[0.04]">
        <Artwork src={artist.thumbnail} alt="" className="h-full w-full" rounded="rounded-full" iconSize={26} />
        <div className="absolute inset-0 rounded-full bg-black/0 transition-colors duration-200 group-hover:bg-black/20" />
      </div>
      <p className="mt-3 truncate text-center text-[12.5px] font-medium text-white/88 transition-colors group-hover:text-white">
        {artist.name}
      </p>
      <p className="mt-1 truncate text-center text-[11px] text-white/38">
        {artist.subscribers ? `${artist.subscribers} monthly listeners` : 'Artist'}
      </p>
    </button>
  )
}
