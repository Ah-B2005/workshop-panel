import { APP_NAME, APP_TAGLINE } from '../constants/labels'

/**
 * Bespoke precision 3D-printing studio emblem:
 * Layered isometric printed cube seated beneath an extruder nozzle silhouette with a warm amber filament drop.
 * Automatically adapts cleanly between Light (Mineral Alabaster) and Dark (Deep Warm Graphite).
 */
function BrandIcon() {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-edge-strong bg-surface shadow-card">
      <svg viewBox="0 0 32 32" aria-hidden fill="none" className="size-6">
        {/* Precision extruder nozzle */}
        <path
          d="M12.5 3.5h7l-1.3 4.2h-4.4L12.5 3.5Z"
          fill="currentColor"
          className="text-ink"
        />
        <path d="M14.2 7.7h3.6L16 10.6l-1.8-2.9Z" fill="currentColor" className="text-ink" />
        {/* Warm molten filament bead */}
        <circle cx="16" cy="12.6" r="1.45" fill="#f59e0b" />
        {/* Stacked isometric printed layers */}
        <path
          d="M16 14.8 26 19.8 16 24.8 6 19.8l10-5Z"
          fill="currentColor"
          fillOpacity={0.14}
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinejoin="round"
          className="text-accent-text"
        />
        <path
          d="M6 23.2 16 28.2 26 23.2"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-ink-secondary"
        />
        <path
          d="M16 14.8v10"
          stroke="currentColor"
          strokeWidth={1.15}
          strokeOpacity={0.35}
          className="text-accent-text"
        />
        <path
          d="M6 19.8l10 5 10-5"
          stroke="currentColor"
          strokeWidth={1.4}
          strokeLinejoin="round"
          className="text-accent-text"
        />
      </svg>
    </span>
  )
}

export function BrandMark({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  void variant
  return (
    <div className="flex items-center gap-2.5">
      <BrandIcon />
      <div className="min-w-0 leading-tight">
        <p className="text-sm font-semibold text-ink">{APP_NAME}</p>
        <p className="truncate text-[11px] text-ink-muted">{APP_TAGLINE}</p>
      </div>
    </div>
  )
}
