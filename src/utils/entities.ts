import type { BaseEntity } from '../types'

/** True for records that are not in سطل زباله. Use it in every list: `data.content.filter(isActive)`. */
export function isActive(entity: BaseEntity): boolean {
  return !entity.deletedAt
}
