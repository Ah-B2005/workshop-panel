import { TEAM_IDS } from '../constants/team'
import type { DeliverableKind, UserId, WebsiteWorkStatus } from '../types'
import { toToman } from '../utils/finance'
import { parseISO, todayISO, toISODate } from '../utils/jalali'

/**
 * v4 -> v5 (Sprint 4, calendar and website project). Non-destructive: every record and nested item is kept.
 * - Milestones join the pages list as `kind: 'milestone'` (done when they had `completedAt`), so
 *   `صفحات و مراحل` is one list. The separate `milestones` array is dropped once moved.
 * - The `in_review` status becomes `in_progress`.
 * - Deliverables trade `isReceived` for a three-way `status` and gain a responsible member and a file link.
 * - Revisions gain a description, a due date and a responsible member. An in-contract revision never keeps
 *   an extra fee; an out-of-contract fee is kept as a whole, non-negative Toman amount.
 * - Every nested item gets its own `deletedAt` for the tab's trash.
 * Tasks already carry `deletedAt` and a due date, so they need nothing.
 */

type UnknownRecord = Record<string, unknown>

const DELIVERABLE_KINDS: readonly DeliverableKind[] = ['domain', 'host', 'photos', 'texts', 'other']

function asRecords(value: unknown): UnknownRecord[] {
  return Array.isArray(value)
    ? value.filter((item): item is UnknownRecord => typeof item === 'object' && item !== null)
    : []
}

const asString = (value: unknown): string => (typeof value === 'string' ? value : '')
const asDateOrNull = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)

function asUserId(value: unknown, fallback: UserId): UserId {
  return TEAM_IDS.find((id) => id === value) ?? fallback
}

function asWorkStatus(value: unknown): WebsiteWorkStatus {
  if (value === 'done' || value === 'todo') return value
  // `in_review` and anything unknown but started.
  return value === 'in_progress' || value === 'in_review' ? 'in_progress' : 'todo'
}

function upgradePage(page: UnknownRecord, owner: UserId): UnknownRecord {
  return {
    ...page,
    kind: page.kind === 'milestone' ? 'milestone' : 'page',
    title: asString(page.title),
    description: asString(page.description),
    status: asWorkStatus(page.status),
    assigneeId: asUserId(page.assigneeId, owner),
    deadline: asDateOrNull(page.deadline),
    previewUrl: asString(page.previewUrl),
    deletedAt: asDateOrNull(page.deletedAt),
  }
}

function milestoneToPage(milestone: UnknownRecord, owner: UserId): UnknownRecord {
  return {
    id: asString(milestone.id),
    kind: 'milestone',
    title: asString(milestone.title),
    description: '',
    status: milestone.completedAt ? 'done' : 'todo',
    assigneeId: asUserId(milestone.assigneeId, owner),
    deadline: asDateOrNull(milestone.dueDate),
    previewUrl: '',
    deletedAt: null,
  }
}

function upgradeDeliverable(deliverable: UnknownRecord, owner: UserId): UnknownRecord {
  const next: UnknownRecord = { ...deliverable }
  const status =
    next.status === 'pending' || next.status === 'incomplete' || next.status === 'received'
      ? next.status
      : next.isReceived === true
        ? 'received'
        : 'pending'
  delete next.isReceived
  return {
    ...next,
    kind: DELIVERABLE_KINDS.find((kind) => kind === next.kind) ?? 'other',
    title: asString(next.title),
    status,
    assigneeId: asUserId(next.assigneeId, owner),
    dueDate: asDateOrNull(next.dueDate),
    receivedAt: status === 'received' ? asDateOrNull(next.receivedAt) : null,
    driveUrl: asString(next.driveUrl),
    note: asString(next.note),
    deletedAt: asDateOrNull(next.deletedAt),
  }
}

function upgradeRevision(revision: UnknownRecord, owner: UserId, fallbackDay: string): UnknownRecord {
  const isOutOfContract = revision.isOutOfContract === true
  const cost = revision.extraCost
  return {
    ...revision,
    title: asString(revision.title),
    description: asString(revision.description),
    requestedAt: asDateOrNull(revision.requestedAt) ?? fallbackDay,
    dueDate: asDateOrNull(revision.dueDate),
    status: asWorkStatus(revision.status),
    assigneeId: asUserId(revision.assigneeId, owner),
    isOutOfContract,
    extraCost:
      isOutOfContract && typeof cost === 'number' && Number.isFinite(cost) && cost > 0 ? toToman(cost) : null,
    deletedAt: asDateOrNull(revision.deletedAt),
  }
}

function upgradeProject(project: UnknownRecord): UnknownRecord {
  const owner = asUserId(project.createdBy, TEAM_IDS[0])
  const created = parseISO(asString(project.createdAt))
  const createdDay = created ? toISODate(created) : todayISO()
  const next: UnknownRecord = { ...project }
  const milestones = asRecords(next.milestones)
  delete next.milestones

  const isArchived = next.status === 'archived' || Boolean(next.archivedAt)
  return {
    ...next,
    status: isArchived ? 'archived' : 'active',
    archivedAt: isArchived ? (asDateOrNull(next.archivedAt) ?? asString(next.updatedAt)) : null,
    launchedAt: asDateOrNull(next.launchedAt),
    pages: [
      ...asRecords(next.pages).map((page) => upgradePage(page, owner)),
      ...milestones.map((milestone) => milestoneToPage(milestone, owner)),
    ],
    deliverables: asRecords(next.deliverables).map((item) => upgradeDeliverable(item, owner)),
    revisions: asRecords(next.revisions).map((item) => upgradeRevision(item, owner, createdDay)),
  }
}

export function migrateToV5(database: UnknownRecord): UnknownRecord {
  return { ...database, websiteProjects: asRecords(database.websiteProjects).map(upgradeProject) }
}
