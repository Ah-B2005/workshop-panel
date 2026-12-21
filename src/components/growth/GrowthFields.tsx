import { useId } from 'react'
import { CHANNEL_COUNT_LABELS } from '../../constants/labels'
import type { ContentPlatform } from '../../types'
import {
  countInputValue,
  deltaTone,
  formatChannelDelta,
  GROWTH_PLATFORMS,
  parseChannelCount,
  type ChannelCountInputs,
  type ChannelDeltas,
} from '../../utils/channelGrowth'
import { StatusPill } from '../StatusPill'
import { Field, INPUT } from '../ui'

/** A channel's change: green when it grew, red when it fell, or a clean quiet `—` when zero/unmeasurable. */
export function GrowthDeltaPill({ delta }: { delta: number | null }) {
  if (delta === null || delta === 0) {
    return (
      <span className="inline-flex items-center px-1.5 text-xs text-ink-muted tabular-nums">
        —
      </span>
    )
  }
  const tone = deltaTone(delta)
  return (
    <StatusPill tone={tone === 'up' ? 'emerald' : tone === 'down' ? 'rose' : 'slate'}>
      <span dir="ltr" className="tabular-nums">
        {formatChannelDelta(delta)}
      </span>
    </StatusPill>
  )
}

/**
 * The three count boxes (Instagram followers, Telegram and Bale members) with their live deltas. Persian, Arabic
 * or Latin digits; on leaving a box a valid number is shown with Persian digits and separators.
 */
export function ChannelCountFields({
  inputs,
  errors,
  deltas,
  onChange,
}: {
  inputs: ChannelCountInputs
  errors: Partial<Record<ContentPlatform, string>>
  /** Live deltas against the reading before; left out where there is nothing to compare (the baseline). */
  deltas?: ChannelDeltas | null
  onChange: (platform: ContentPlatform, value: string) => void
}) {
  const id = useId()
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {GROWTH_PLATFORMS.map((platform) => {
        const fieldId = `${id}-${platform}`
        const error = errors[platform]
        return (
          <Field key={platform} label={CHANNEL_COUNT_LABELS[platform]} htmlFor={fieldId} error={error}>
            <div className="flex items-center gap-2">
              <input
                id={fieldId}
                inputMode="numeric"
                dir="ltr"
                value={inputs[platform]}
                onChange={(event) => onChange(platform, event.target.value)}
                onBlur={(event) => {
                  const parsed = parseChannelCount(event.target.value)
                  if (!parsed.ok || parsed.value === null) return
                  const formatted = countInputValue(parsed.value)
                  if (formatted !== event.target.value) onChange(platform, formatted)
                }}
                aria-invalid={Boolean(error)}
                autoComplete="off"
                className={`${INPUT} min-w-0 text-end tabular-nums`}
              />
              {deltas && deltas[platform] !== null && <GrowthDeltaPill delta={deltas[platform]} />}
            </div>
          </Field>
        )
      })}
    </div>
  )
}
