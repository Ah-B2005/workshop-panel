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

/**
 * How each column of بورد تولید looks: its own colour, icon and step number, so neighbouring stages never blur
 * together. `نیاز به اصلاح` is a side branch (a card only enters it from `تایید بیک‌محمدلو` and goes back there), so it
 * has no step number and no forward arrow out of it. Static class names only: Tailwind must see them whole.
 */

export interface StageTheme {
  icon: LucideIcon
  /** Column body: a soft tint and a matching border, so white cards stand out. */
  body: string
  /** Header strip. */
  header: string
  /** Step number (or return icon) badge. */
  badge: string
  /** The stage icon. */
  iconColor: string
  /** Card count. */
  count: string
}

/** The column palettes, shared with the sales board. */
export const STAGE_PALETTE = {
  slate: {
    body: 'border-slate-200 bg-slate-50',
    header: 'border-slate-200 bg-slate-100/80 text-slate-900',
    badge: 'bg-slate-600 text-white',
    iconColor: 'text-slate-500',
    count: 'bg-white text-slate-700 ring-slate-200',
  },
  sky: {
    body: 'border-sky-200/80 bg-sky-50/60',
    header: 'border-sky-200/80 bg-sky-100/70 text-sky-950',
    badge: 'bg-sky-600 text-white',
    iconColor: 'text-sky-600',
    count: 'bg-white text-sky-800 ring-sky-200',
  },
  indigo: {
    body: 'border-indigo-200/80 bg-indigo-50/50',
    header: 'border-indigo-200/80 bg-indigo-100/60 text-indigo-950',
    badge: 'bg-indigo-600 text-white',
    iconColor: 'text-indigo-600',
    count: 'bg-white text-indigo-800 ring-indigo-200',
  },
  cyan: {
    body: 'border-cyan-200/80 bg-cyan-50/60',
    header: 'border-cyan-200/80 bg-cyan-100/60 text-cyan-950',
    badge: 'bg-cyan-700 text-white',
    iconColor: 'text-cyan-700',
    count: 'bg-white text-cyan-800 ring-cyan-200',
  },
  amber: {
    body: 'border-amber-200/80 bg-amber-50/60',
    header: 'border-amber-200/80 bg-amber-100/60 text-amber-950',
    badge: 'bg-amber-600 text-white',
    iconColor: 'text-amber-600',
    count: 'bg-white text-amber-800 ring-amber-200',
  },
  rose: {
    body: 'border-rose-200/80 bg-rose-50/60',
    header: 'border-rose-200/80 bg-rose-100/60 text-rose-950',
    badge: 'bg-rose-600 text-white',
    iconColor: 'text-rose-600',
    count: 'bg-white text-rose-800 ring-rose-200',
  },
  teal: {
    body: 'border-teal-200/80 bg-teal-50/60',
    header: 'border-teal-200/80 bg-teal-100/60 text-teal-950',
    badge: 'bg-teal-600 text-white',
    iconColor: 'text-teal-600',
    count: 'bg-white text-teal-800 ring-teal-200',
  },
  emerald: {
    body: 'border-emerald-200/80 bg-emerald-50/60',
    header: 'border-emerald-200/80 bg-emerald-100/60 text-emerald-950',
    badge: 'bg-emerald-600 text-white',
    iconColor: 'text-emerald-600',
    count: 'bg-white text-emerald-800 ring-emerald-200',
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

/** A side branch: entered from review and left back to review, never a step on the way to publishing. */
export function isSideBranchStage(stage: ContentStage): boolean {
  return stage === 'needs_revision'
}

/** The 1-based step of a stage on its track's main line, or `null` for the side branch. */
export function getStageStep(track: ContentTrack, stage: ContentStage): number | null {
  if (isSideBranchStage(stage)) return null
  const mainLine = getTrackStages(track).filter((candidate) => !isSideBranchStage(candidate))
  const index = mainLine.indexOf(stage)
  return index === -1 ? null : index + 1
}

/**
 * What sits between a column and the next one: a forward arrow on the main line, a return mark before the
 * side branch, and nothing after it (it does not lead to the next column).
 */
export type StageConnector = 'forward' | 'return' | 'none'

export function getStageConnector(current: ContentStage, next: ContentStage): StageConnector {
  if (isSideBranchStage(next)) return 'return'
  if (isSideBranchStage(current)) return 'none'
  return 'forward'
}
