import logo from '../../../../build/icon.png'

export function BrandLogo({ className }: { className: string }) {
  return <img src={logo} alt="" draggable={false} className={`shrink-0 object-contain ${className}`} />
}
