import { Eye } from 'lucide-react'
import type { UserId } from '../types'
import { readOnlyBannerText } from '../utils/permissions'

/** Top of a drawer or form opened by a member who may look but not change (`utils/permissions.ts`). */
export function ReadOnlyBanner({ assigneeId }: { assigneeId: UserId }) {
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm leading-6 text-sky-900 ring-1 ring-sky-200 ring-inset"
    >
      <Eye aria-hidden className="mt-1 size-4 shrink-0 text-sky-600" />
      {readOnlyBannerText(assigneeId)}
    </p>
  )
}
