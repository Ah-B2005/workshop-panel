import { APP_NAME, APP_TAGLINE } from '../constants/labels'

/** Indigo tile: nozzle, an amber drop of filament and three printed layers. Same drawing as public/favicon.svg. */
function BrandIcon() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className="size-8 shrink-0">
      <rect width="32" height="32" rx="8" fill="#4f46e5" />
      <path d="M12 6h8l-1.5 4h-5z" fill="#ffffff" />
      <circle cx="16" cy="12.6" r="1.5" fill="#fbbf24" />
      <rect x="8" y="15.5" width="16" height="2.6" rx="1.3" fill="#ffffff" />
      <rect x="8" y="20" width="16" height="2.6" rx="1.3" fill="#ffffff" opacity=".75" />
      <rect x="8" y="24.5" width="16" height="2.6" rx="1.3" fill="#ffffff" opacity=".5" />
    </svg>
  )
}

export function BrandMark({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  const isDark = variant === 'dark'
  return (
    <div className="flex items-center gap-2.5">
      <BrandIcon />
      <div className="min-w-0 leading-tight">
        <p className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>{APP_NAME}</p>
        <p className={`truncate text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          {APP_TAGLINE}
        </p>
      </div>
    </div>
  )
}
