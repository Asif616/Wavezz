import { ListMusic } from 'lucide-react'
import { Artwork } from './Artwork'

export function PlaylistCover({ thumbnails, className }: { thumbnails: string[]; className: string }) {
  const mosaic = thumbnails.length === 4
  return (
    <div aria-hidden="true" className={`grid shrink-0 overflow-hidden bg-primary/10 text-primary/75 ${mosaic ? 'grid-cols-2 grid-rows-2' : 'place-items-center'} ${className}`}>
      {thumbnails.length ? (
        thumbnails.slice(0, mosaic ? 4 : 1).map((url) => (
          <Artwork key={url} src={url} className="h-full w-full" rounded="rounded-none" />
        ))
      ) : <ListMusic className="h-[44%] w-[44%]" strokeWidth={1.6} />}
    </div>
  )
}
