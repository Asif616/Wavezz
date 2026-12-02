export function Equalizer({ className = '', barClassName = 'bg-primary' }: { className?: string; barClassName?: string }) {
  return (
    <div className={`flex h-3.5 items-end gap-[2px] ${className}`} aria-hidden>
      {[0, 0.18, 0.36, 0.1].map((delay, i) => (
        <span
          key={i}
          className={`eq-bar w-[2.5px] rounded-full ${barClassName}`}
          style={{ height: '100%', animationDelay: `${delay}s` }}
        />
      ))}
    </div>
  )
}
