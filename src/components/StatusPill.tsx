import type { ReactNode } from 'react'

export type PillTone = 'emerald' | 'amber' | 'rose' | 'sky' | 'indigo' | 'teal' | 'slate'
export type PillVariant = 'tonal' | 'ghost'

const TONES: Record<PillTone, { surface: string; ghost: string; dot: string }> = {
  emerald: {
    surface: 'bg-tone-emerald-bg text-tone-emerald-text border-tone-emerald-border',
    ghost: 'bg-transparent text-ink-secondary border-edge-strong/80',
    dot: 'bg-tone-emerald-dot',
  },
  amber: {
    surface: 'bg-tone-amber-bg text-tone-amber-text border-tone-amber-border',
    ghost: 'bg-transparent text-ink-secondary border-edge-strong/80',
    dot: 'bg-tone-amber-dot',
  },
  rose: {
    surface: 'bg-tone-crimson-bg text-tone-crimson-text border-tone-crimson-border',
    ghost: 'bg-transparent text-ink-secondary border-edge-strong/80',
    dot: 'bg-tone-crimson-dot',
  },
  sky: {
    surface: 'bg-tone-sky-bg text-tone-sky-text border-tone-sky-border',
    ghost: 'bg-transparent text-ink-secondary border-edge-strong/80',
    dot: 'bg-tone-sky-dot',
  },
  indigo: {
    surface: 'bg-tone-cobalt-bg text-tone-cobalt-text border-tone-cobalt-border',
    ghost: 'bg-transparent text-ink-secondary border-edge-strong/80',
    dot: 'bg-tone-cobalt-dot',
  },
  teal: {
    surface: 'bg-tone-teal-bg text-tone-teal-text border-tone-teal-border',
    ghost: 'bg-transparent text-ink-secondary border-edge-strong/80',
    dot: 'bg-tone-teal-dot',
  },
  slate: {
    surface: 'bg-tone-neutral-bg text-tone-neutral-text border-tone-neutral-border',
    ghost: 'bg-transparent text-ink-muted border-edge',
    dot: 'bg-tone-neutral-dot',
  },
}

/**
 * Status label with visual role hierarchy:
 * - `ghost`: quiet outline pill for category tags (`محتوا` / `فروش` / `سایت` / `عمومی`).
 * - `tonal` (default): soft tinted pill for workflow stages and status badges.
 * - `isPulsing`: calm breathing halo ONLY for genuinely urgent or live active indicators.
 */
export function StatusPill({
  tone,
  variant = 'tonal',
  isPulsing = false,
  children,
}: {
  tone: PillTone
  variant?: PillVariant
  isPulsing?: boolean
  children: ReactNode
}) {
  const { surface, ghost, dot } = TONES[tone]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap tabular-nums ${
        variant === 'ghost' ? ghost : surface
      }`}
    >
      <span aria-hidden className="relative flex size-2 shrink-0 items-center justify-center">
        {isPulsing && (
          <span className={`absolute inset-0 rounded-full motion-safe:animate-pulse-calm ${dot}`} />
        )}
        <span className={`relative size-1.5 rounded-full ${dot}`} />
      </span>
      {children}
    </span>
  )
}
