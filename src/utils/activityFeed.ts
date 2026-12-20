import { LEAD_STAGE_LABELS } from '../constants/labels'

/**
 * Reading stored activity history (`activityLog`). Every record keeps its own log, shown in its drawer; the
 * dashboard no longer has a team-wide timeline.
 */

/** Customer stages from before v4 still appear in older activity history. */
const LEGACY_LEAD_STAGE_LABELS: Record<string, string> = {
  new: 'جدید',
  in_conversation: 'در حال گفتگو',
}

/** The label of a lead stage written in a `stage_changed` entry, old v3 stages included. */
export function leadStageLabel(stage: string): string | null {
  const labels: Record<string, string> = LEAD_STAGE_LABELS
  return labels[stage] ?? LEGACY_LEAD_STAGE_LABELS[stage] ?? null
}
