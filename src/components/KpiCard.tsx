import type { LucideIcon } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { useSpotlight } from '../hooks/useSpotlight'

export type KpiTone = 'indigo' | 'emerald' | 'amber' | 'sky' | 'rose'

const ICON_TONES: Record<KpiTone, string> = {
  indigo: 'bg-tone-cobalt-bg text-tone-cobalt-text border-tone-cobalt-border',
  emerald: 'bg-tone-emerald-bg text-tone-emerald-text border-tone-emerald-border',
  amber: 'bg-tone-amber-bg text-tone-amber-text border-tone-amber-border',
  sky: 'bg-tone-sky-bg text-tone-sky-text border-tone-sky-border',
  rose: 'bg-tone-crimson-bg text-tone-crimson-text border-tone-crimson-border',
}

interface KpiCardProps {
  icon: LucideIcon
  tone: KpiTone
  label: ReactNode
  value: ReactNode
  unit?: string
  hint?: ReactNode
  badge?: ReactNode
  children?: ReactNode
  staggerIndex?: number
  isHighlighted?: boolean
}

export function KpiCard({
  icon: Icon,
  tone,
  label,
  value,
  unit,
  hint,
  badge,
  children,
  staggerIndex,
  isHighlighted = false,
}: KpiCardProps) {
  const spotlight = useSpotlight()
  const delayMs = staggerIndex !== undefined ? Math.min(staggerIndex, 6) * 65 : 0
  const style: CSSProperties | undefined =
    staggerIndex !== undefined ? { animationDelay: `${delayMs}ms` } : undefined
  const figureStyle: CSSProperties = { animationDelay: `${delayMs + 120}ms` }

  return (
    <div
      style={style}
      {...spotlight}
      className={`studio-kpi-card spotlight-surface flex flex-col overflow-hidden p-4 sm:p-5 ${
        isHighlighted ? 'hero-studio-wash border-accent/35' : ''
      } ${staggerIndex !== undefined ? 'animate-card-in' : ''}`}
    >
      {isHighlighted && (
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-accent" />
      )}
      <div className="relative z-[1] flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`studio-keycap flex size-8.5 shrink-0 items-center justify-center rounded-lg border ${ICON_TONES[tone]}`}
          >
            <Icon aria-hidden className="size-4" />
          </span>
          <p className="text-xs font-medium text-ink-muted">{label}</p>
        </div>
        {badge}
      </div>
      <p style={figureStyle} className="kpi-figure-in relative z-[1] mt-4 flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-[26px] leading-none font-semibold whitespace-nowrap text-ink tabular-nums">
          {value}
        </span>
        {unit && <span className="text-xs font-normal text-ink-muted">{unit}</span>}
      </p>
      {hint && <div className="relative z-[1] mt-2 text-xs leading-5 text-ink-secondary">{hint}</div>}
      {children && <div className="relative z-[1] mt-3.5">{children}</div>}
    </div>
  )
}

interface MeterSegment {
  value: number
  className: string
  /** Add slow specular shimmer sweep for completed/published fill segments. */
  shimmer?: boolean
}

/**
 * Precision 8px layered graduated track, filling from inline-start with a 700ms mount reveal.
 * Supports solid shimmering completed segments and 45° diagonal 3D-infill hatch for in-progress work.
 */
export function MeterBar({
  segments,
  max,
  markerAt,
  label,
}: {
  segments: readonly MeterSegment[]
  max: number
  markerAt?: number
  label: string
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0)
  const scale = Math.max(max, total, 1)

  return (
    <div role="img" aria-label={label} className="meter-track-layered relative h-2.5 w-full rounded-full">
      <div className="flex h-full gap-0.5 overflow-hidden rounded-full p-[1.5px]">
        {segments.map(
          (segment, index) =>
            segment.value > 0 && (
              <span
                key={index}
                className={`relative h-full overflow-hidden rounded-full transition-[width] duration-300 meter-fill-reveal ${
                  segment.shimmer ? 'meter-shimmer-sweep' : ''
                } ${segment.className}`}
                style={{
                  width: `${(segment.value / scale) * 100}%`,
                  animationDelay: `${140 + index * 110}ms`,
                }}
              />
            ),
        )}
      </div>
      {markerAt !== undefined && markerAt > 0 && (
        <span
          aria-hidden
          className="absolute -inset-y-1 w-[2px] rounded-full bg-ink-secondary shadow-[0_0_0_1px_var(--surface-card)]"
          style={{ insetInlineStart: `${(markerAt / scale) * 100}%` }}
        />
      )}
    </div>
  )
}
