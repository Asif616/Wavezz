import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'

export function OfflineBanner() {
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const goOnline = (): void => setOnline(true)
    const goOffline = (): void => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  if (online) return null

  return (
    <div
      role="status"
      className="pointer-events-none fixed left-1/2 top-[50px] z-[90] -translate-x-1/2 animate-in"
    >
      <div className="flex items-center gap-2 rounded-full border border-amber-300/20 bg-[#241d13]/95 px-3.5 py-2 text-[11.5px] text-amber-100/90 shadow-xl shadow-black/40 backdrop-blur-xl">
        <WifiOff size={13} className="text-amber-300" />
        You&apos;re offline. Search and new tracks need a connection.
      </div>
    </div>
  )
}
