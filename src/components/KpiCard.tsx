import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { CARD } from './ui'

export type KpiTone = 'indigo' | 'emerald' | 'amber' | 'sky' | 'rose'

const ICON_TONES: Record<KpiTone, string> = {
  indigo: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
  emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  amber: 'bg-amber-50 text-amber-600 ring-amber-100',
  sky: 'bg-sky-50 text-sky-600 ring-sky-100',
  rose: 'bg-rose-50 text-rose-600 ring-rose-100',
}

interface KpiCardProps {
  icon: LucideIcon
  tone: KpiTone
  label: ReactNode
  value: ReactNode
  /** Shown smaller beside the value, e.g. `تومان`. */
  unit?: string
  hint?: ReactNode
  /** At most one or two pills, kept beside the label. */
  badge?: ReactNode
  /** Progress bar or extra detail under the figure. */
  children?: ReactNode
}

export function KpiCard({ icon: Icon, tone, label, value, unit, hint, badge, children }: KpiCardProps) {
  return (
    <div className={`${CARD} flex flex-col p-4`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${ICON_TONES[tone]}`}
          >
            <Icon aria-hidden className="size-4.5" />
          </span>
          <p className="text-sm font-medium text-slate-600">{label}</p>
        </div>
        {badge}
      </div>
      <p className="mt-3 flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-2xl font-bold whitespace-nowrap text-slate-900 tabular-nums">
          {value}
        </span>
        {unit && <span className="text-sm text-slate-500">{unit}</span>}
      </p>
      {hint && <div className="mt-1 text-xs leading-5 text-slate-500">{hint}</div>}
      {children && <div className="mt-3">{children}</div>}
    </div>
  )
}

interface MeterSegment {
  value: number
  className: string
}

/**
 * Thin bar of one or more segments, filling from the start edge. `markerAt` draws a tick, e.g. a minimum
 * target. `label` is what a screen reader hears instead of the bar.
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
    <div role="img" aria-label={label} className="relative h-2 w-full rounded-full bg-slate-100">
      <div className="flex h-full gap-0.5">
        {segments.map(
          (segment, index) =>
            segment.value > 0 && (
              <span
                key={index}
                className={`h-full rounded-full ${segment.className}`}
                style={{ width: `${(segment.value / scale) * 100}%` }}
              />
            ),
        )}
      </div>
      {markerAt !== undefined && markerAt > 0 && (
        <span
          aria-hidden
          className="absolute -inset-y-1 w-0.5 rounded-full bg-slate-400"
          style={{ insetInlineStart: `${(markerAt / scale) * 100}%` }}
        />
      )}
    </div>
  )
}
