import { Eye } from 'lucide-react'
import type { UserId } from '../types'
import { readOnlyBannerText } from '../utils/permissions'

/** Top of a drawer or form opened by a member who may look but not change (`utils/permissions.ts`). */
export function ReadOnlyBanner({ assigneeId }: { assigneeId: UserId }) {
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-lg border border-tone-sky-border bg-tone-sky-bg px-3 py-2 text-xs leading-6 font-medium text-tone-sky-text sm:text-sm"
    >
      <Eye aria-hidden className="mt-1 size-4 shrink-0 text-tone-sky-dot" />
      {readOnlyBannerText(assigneeId)}
    </p>
  )
}
