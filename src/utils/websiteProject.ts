import type { Database, WebsiteProject } from '../types'
import { isActive } from './entities'

/**
 * The one website project record of the workshop. Since Batch 4 it is the home of پشتیبانی سایت: its
 * `revisions` list holds the support tickets (`utils/siteSupport.ts`), each with its own soft delete. The legacy
 * build-phase `pages` and `deliverables` stay in storage and backups and are no longer shown.
 */

/** The live project; the first one created when, unusually, there are several. */
export function getWebsiteProject(data: Pick<Database, 'websiteProjects'>): WebsiteProject | null {
  return (
    data.websiteProjects
      .filter(isActive)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null
  )
}

export function isItemLive(item: { deletedAt?: string | null }): boolean {
  return !item.deletedAt
}

export function liveItems<T extends { deletedAt?: string | null }>(items: readonly T[]): T[] {
  return items.filter(isItemLive)
}

/** Items in the trash, most recently deleted first. */
export function trashedItems<T extends { deletedAt?: string | null }>(items: readonly T[]): T[] {
  return items
    .filter((item) => !isItemLive(item))
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
}
