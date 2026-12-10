import type { CSSProperties } from 'react'
import { Artwork } from './Artwork'

export function PlayingRecord({
  thumbnail,
  spinning,
  style,
  glow = true
}: {
  thumbnail?: string
  spinning: boolean
  style?: CSSProperties
  glow?: boolean
}) {
  return (
    <div aria-hidden="true" style={style} className="wz-record relative isolate aspect-square shrink-0">
      {glow && <div className="absolute inset-2 -z-10 rounded-full bg-primary/20 blur-2xl" />}
      <div className="wz-record-rotor absolute inset-0 grid place-items-center rounded-full border border-primary/20 shadow-[0_24px_56px_-16px_#000]" data-spinning={spinning}>
        <Artwork src={thumbnail} className="h-[78%] w-[78%] ring-1 ring-primary/25" rounded="rounded-full" iconSize={42} />
        <div className="pointer-events-none absolute inset-0 rounded-full bg-linear-to-br from-white/12 via-transparent to-black/25" />
      </div>
      <span className="pointer-events-none absolute left-1/2 top-1/2 grid size-[12%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-primary/25 bg-[#201b2b] shadow-[0_0_12px_#0008]">
        <span className="size-[37%] rounded-full border border-white/12 bg-[#0b0a0f]" />
      </span>
    </div>
  )
}
