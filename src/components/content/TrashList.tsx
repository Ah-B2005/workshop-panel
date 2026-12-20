import { ArchiveRestore, Trash2 } from 'lucide-react'
import { CONTENT_ARCHIVE_LABEL, CONTENT_TRACK_SHORT_LABELS, GLOSSARY } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { ContentItem } from '../../types'
import { getStageLabel, isArchivedContent } from '../../utils/contentWorkflow'
import { formatJalaliDateTime } from '../../utils/jalali'
import { buttonClass, CARD, EmptyState } from '../ui'

/**
 * The only place soft-deleted content is shown. `بازیابی` only on the cards the member may change (their own,
 * or any for the project manager); the handler checks again.
 */
export function TrashList({ items }: { items: readonly ContentItem[] }) {
  const { restore } = useApp()
  const { canMutate, ensureCanMutate } = usePermissions()
  const toast = useToast()
  const today = useToday()

  const handleRestore = async (item: ContentItem) => {
    if (!ensureCanMutate(item.assigneeId)) return
    try {
      await restore('content', item.id)
      // A card published in an earlier month goes back to the archive, not to the board.
      const place = isArchivedContent(item, today) ? CONTENT_ARCHIVE_LABEL : 'بورد'
      toast.success(`«${item.title}» بازیابی شد و به ${place} برگشت.`)
    } catch {
      toast.error('بازیابی انجام نشد. دوباره تلاش کنید.')
    }
  }

  const rows = [...items].sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))

  return (
    <section aria-label={GLOSSARY.trash} className={CARD}>
      {rows.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {rows.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium break-words text-slate-800">{item.title}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {CONTENT_TRACK_SHORT_LABELS[item.track]}، {getStageLabel(item.track, item.stage)}
                  {item.deletedAt && ` · حذف در ${formatJalaliDateTime(item.deletedAt, 'short')}`}
                </p>
              </div>
              {canMutate(item.assigneeId) && (
                <button type="button" onClick={() => handleRestore(item)} className={buttonClass('secondary', 'sm')}>
                  <ArchiveRestore aria-hidden className="size-3.5" />
                  بازیابی
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Trash2}
          title={`${GLOSSARY.trash} خالی است`}
          description="کارت‌هایی که به سطل زباله می‌روند اینجا می‌مانند تا بازیابی شوند."
        />
      )}
    </section>
  )
}
