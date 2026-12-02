import type { AlbumSummary } from '@shared/types'
import { useUiStore } from '../store/uiStore'
import { Artwork } from './Artwork'

export function AlbumCard({ album }: { album: AlbumSummary }) {
  const go = useUiStore((s) => s.go)

  return (
    <button onClick={() => go({ name: 'album', id: album.id })} className="group min-w-0 text-left">
      <div className="relative aspect-square overflow-hidden rounded-xl bg-white/[0.04]">
        <Artwork src={album.thumbnail} alt="" className="h-full w-full" rounded="rounded-xl" iconSize={26} />
        <div className="absolute inset-0 bg-black/0 transition-colors duration-200 group-hover:bg-black/20" />
      </div>
      <p className="mt-2.5 truncate text-[12.5px] font-medium text-white/88 transition-colors group-hover:text-white">
        {album.title}
      </p>
      <p className="mt-1 truncate text-[11px] text-white/38">
        {album.artists.length ? album.artists.join(', ') : album.year ? `Album · ${album.year}` : 'Album'}
      </p>
    </button>
  )
}
