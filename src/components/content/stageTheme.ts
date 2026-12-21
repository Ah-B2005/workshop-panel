import {
  BadgeCheck,
  Camera,
  CircleCheckBig,
  FileText,
  Lightbulb,
  PenLine,
  Scissors,
  Undo2,
  Upload,
  type LucideIcon,
} from 'lucide-react'
import type { ContentStage, ContentTrack } from '../../types'
import { getTrackStages } from '../../utils/contentWorkflow'

export interface StageTheme {
  icon: LucideIcon
  body: string
  header: string
  topBar: string
  dot: string
  badge: string
  iconColor: string
  count: string
}

/**
 * Unified calm studio Kanban column palettes shared by content and sales boards.
 * Neutral recessed column shells with a crisp 2px top stage accent line and subtle header-only tint
 * so lifted task/lead cards hold primary visual focus in both Light and Dark themes.
 */
export const STAGE_PALETTE = {
  slate: {
    body: 'border-edge bg-rail/60',
    header: 'border-edge-subtle bg-subtle/50 text-ink',
    topBar: 'bg-tone-neutral-dot',
    dot: 'bg-tone-neutral-dot',
    badge: 'border border-edge-strong bg-surface text-ink-secondary',
    iconColor: 'text-ink-muted',
    count: 'border-edge bg-subtle text-ink-secondary',
  },
  sky: {
    body: 'border-edge bg-rail/60',
    header: 'border-edge-subtle bg-tone-sky-bg/45 text-ink',
    topBar: 'bg-tone-sky-dot',
    dot: 'bg-tone-sky-dot',
    badge: 'border border-tone-sky-border bg-tone-sky-bg text-tone-sky-text',
    iconColor: 'text-tone-sky-text',
    count: 'border-edge bg-subtle text-ink-secondary',
  },
  indigo: {
    body: 'border-edge bg-rail/60',
    header: 'border-edge-subtle bg-tone-cobalt-bg/45 text-ink',
    topBar: 'bg-accent',
    dot: 'bg-accent',
    badge: 'border border-tone-cobalt-border bg-tone-cobalt-bg text-accent-text',
    iconColor: 'text-accent-text',
    count: 'border-edge bg-subtle text-ink-secondary',
  },
  cyan: {
    body: 'border-edge bg-rail/60',
    header: 'border-edge-subtle bg-cyan-500/8 text-ink',
    topBar: 'bg-cyan-600 dark:bg-cyan-400',
    dot: 'bg-cyan-600 dark:bg-cyan-400',
    badge: 'border border-cyan-700/20 bg-cyan-500/12 text-cyan-800 dark:border-cyan-400/25 dark:bg-cyan-400/14 dark:text-cyan-300',
    iconColor: 'text-cyan-700 dark:text-cyan-300',
    count: 'border-edge bg-subtle text-ink-secondary',
  },
  amber: {
    body: 'border-edge bg-rail/60',
    header: 'border-edge-subtle bg-tone-amber-bg/45 text-ink',
    topBar: 'bg-tone-amber-dot',
    dot: 'bg-tone-amber-dot',
    badge: 'border border-tone-amber-border bg-tone-amber-bg text-tone-amber-text',
    iconColor: 'text-tone-amber-text',
    count: 'border-edge bg-subtle text-ink-secondary',
  },
  rose: {
    body: 'border-tone-rose-border/75 bg-rail/60',
    header: 'border-edge-subtle bg-tone-crimson-bg/50 text-ink',
    topBar: 'bg-tone-crimson-dot',
    dot: 'bg-tone-crimson-dot',
    badge: 'border border-tone-crimson-border bg-tone-crimson-bg text-tone-crimson-text',
    iconColor: 'text-tone-crimson-text',
    count: 'border-tone-crimson-border/60 bg-subtle text-tone-crimson-text',
  },
  teal: {
    body: 'border-edge bg-rail/60',
    header: 'border-edge-subtle bg-teal-500/8 text-ink',
    topBar: 'bg-teal-600 dark:bg-teal-400',
    dot: 'bg-teal-600 dark:bg-teal-400',
    badge: 'border border-teal-700/20 bg-teal-500/12 text-teal-800 dark:border-teal-400/25 dark:bg-teal-400/14 dark:text-teal-300',
    iconColor: 'text-teal-700 dark:text-teal-300',
    count: 'border-edge bg-subtle text-ink-secondary',
  },
  emerald: {
    body: 'border-edge bg-rail/60',
    header: 'border-edge-subtle bg-tone-emerald-bg/45 text-ink',
    topBar: 'bg-tone-emerald-dot',
    dot: 'bg-tone-emerald-dot',
    badge: 'border border-tone-emerald-border bg-tone-emerald-bg text-tone-emerald-text',
    iconColor: 'text-tone-emerald-text',
    count: 'border-edge bg-subtle text-ink-secondary',
  },
} as const

const REELS_THEMES: Record<ContentStage, StageTheme> = {
  idea: { icon: Lightbulb, ...STAGE_PALETTE.slate },
  script_approval: { icon: FileText, ...STAGE_PALETTE.sky },
  ready_to_shoot: { icon: Camera, ...STAGE_PALETTE.indigo },
  editing: { icon: Scissors, ...STAGE_PALETTE.cyan },
  team_review: { icon: BadgeCheck, ...STAGE_PALETTE.amber },
  needs_revision: { icon: Undo2, ...STAGE_PALETTE.rose },
  ready_to_upload: { icon: Upload, ...STAGE_PALETTE.teal },
  published: { icon: CircleCheckBig, ...STAGE_PALETTE.emerald },
}

const TEXT_THEMES: Partial<Record<ContentStage, StageTheme>> = {
  idea: { icon: PenLine, ...STAGE_PALETTE.slate },
}

export function getStageTheme(track: ContentTrack, stage: ContentStage): StageTheme {
  return (track === 'text' ? TEXT_THEMES[stage] : undefined) ?? REELS_THEMES[stage]
}

export function isSideBranchStage(stage: ContentStage): boolean {
  return stage === 'needs_revision'
}

export function getStageStep(track: ContentTrack, stage: ContentStage): number | null {
  if (isSideBranchStage(stage)) return null
  const mainLine = getTrackStages(track).filter((candidate) => !isSideBranchStage(candidate))
  const index = mainLine.indexOf(stage)
  return index === -1 ? null : index + 1
}

export type StageConnector = 'forward' | 'return' | 'none'

export function getStageConnector(current: ContentStage, next: ContentStage): StageConnector {
  if (isSideBranchStage(next)) return 'return'
  if (isSideBranchStage(current)) return 'none'
  return 'forward'
}
