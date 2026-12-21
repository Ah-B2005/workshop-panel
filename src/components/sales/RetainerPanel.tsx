import { FileSignature, Lock } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { CLIENT_SETTLEMENT_LABELS, RETAINER_LABEL } from '../../constants/labels'
import { usePermissions } from '../../hooks/usePermissions'
import type { JalaliMonthKey } from '../../types'
import type { RetainerLine } from '../../utils/financeSelectors'
import { formatToman } from '../../utils/format'
import { formatJalaliMonthKey } from '../../utils/jalali'
import { StatusPill } from '../StatusPill'
import { buttonClass, FIELD_FOCUS, SegmentedControl } from '../ui'
import { ContractRateModal } from './ContractRateModal'
import { SettlementPill } from './SalesPills'
import { useSettlement } from './useSettlement'

export function RetainerPanel({ line, currentMonth }: { line: RetainerLine; currentMonth: JalaliMonthKey }) {
  const { canSettle, canChangeRate } = usePermissions()
  const { setRetainerSettled, saveRetainerNote } = useSettlement()
  const id = useId()
  const [isRateOpen, setIsRateOpen] = useState(false)
  const [noteDraft, setNoteDraft] = useState<{ base: string; value: string }>({ base: line.note, value: line.note })
  const note = noteDraft.base === line.note ? noteDraft.value : line.note
  const monthLabel = formatJalaliMonthKey(line.month)

  const handleNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (await saveRetainerNote(line.month, note)) setNoteDraft({ base: note.trim(), value: note.trim() })
  }

  return (
    <div className="space-y-3.5 rounded-lg border border-edge bg-subtle/70 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-ink">
          {RETAINER_LABEL} {monthLabel}
        </h3>
        {line.isBillable ? (
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink tabular-nums">
            <Lock aria-hidden className="size-3.5 text-ink-muted" />
            {formatToman(line.amount)}
          </span>
        ) : (
          <StatusPill tone="slate">خارج از دوره فعال قرارداد</StatusPill>
        )}
        <span className="text-xs text-ink-muted">طبق نرخ قرارداد</span>
        {canChangeRate && (
          <button
            type="button"
            onClick={() => setIsRateOpen(true)}
            className={`${buttonClass('secondary', 'sm')} ms-auto`}
          >
            <FileSignature aria-hidden className="size-3.5" />
            تغییر نرخ قرارداد
          </button>
        )}
      </div>

      {line.isBillable && (
        <div className="flex flex-wrap items-start gap-4">
          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-secondary">واریز حق‌الزحمه ثابت توسط کارفرما</p>
            {canSettle ? (
              <SegmentedControl
                label="واریز حق‌الزحمه ثابت توسط کارفرما"
                value={line.isSettled ? 'settled' : 'pending'}
                onChange={(value) => void setRetainerSettled(line.month, value === 'settled')}
                options={[
                  { value: 'pending', label: CLIENT_SETTLEMENT_LABELS.pending },
                  { value: 'settled', label: CLIENT_SETTLEMENT_LABELS.settled },
                ]}
              />
            ) : (
              <SettlementPill isSettled={line.isSettled} />
            )}
          </div>
          {canSettle ? (
            <form onSubmit={handleNote} className="min-w-56 flex-1 sm:max-w-md">
              <label htmlFor={`${id}-note`} className="mb-1.5 block text-xs font-medium text-ink-secondary">
                یادداشت (اختیاری)
              </label>
              <div className="flex gap-2">
                <input
                  id={`${id}-note`}
                  value={note}
                  onChange={(event) => setNoteDraft({ base: line.note, value: event.target.value })}
                  placeholder="اختیاری: تاریخ واریز، شماره پیگیری یا توضیح..."
                  autoComplete="off"
                  className={`block min-h-10 w-full min-w-0 rounded-lg border border-edge bg-input px-3 text-sm text-ink placeholder:text-ink-muted hover:border-edge-strong sm:min-h-9 ${FIELD_FOCUS}`}
                />
                <button type="submit" disabled={note.trim() === line.note.trim()} className={buttonClass('secondary', 'sm')}>
                  ذخیره
                </button>
              </div>
            </form>
          ) : (
            line.note.trim() && (
              <p className="min-w-0 flex-1 text-xs leading-6 text-ink-secondary">
                <span className="font-medium text-ink">یادداشت: </span>
                {line.note.trim()}
              </p>
            )
          )}
        </div>
      )}

      {isRateOpen && canChangeRate && <ContractRateModal currentMonth={currentMonth} onClose={() => setIsRateOpen(false)} />}
    </div>
  )
}
