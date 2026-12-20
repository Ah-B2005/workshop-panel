import { Check, CheckCircle2, Circle } from 'lucide-react'
import type { UserId } from '../types'
import { readOnlyTaskTitle } from '../utils/permissions'

/**
 * The tick of a general task or a Phase 0 item. `isLocked`: the member on screen may not change it
 * (`utils/permissions.ts`), so it is disabled, dimmed and names the task's owner on hover. The caller's handler still checks
 * again before it writes.
 * `className` sizes and places the 44px (or 36px) hit area; `shape` picks the square box or the circle.
 */
export function TaskCheckbox({
  isChecked,
  label,
  isLocked = false,
  ownerId,
  onToggle,
  shape = 'box',
  className = '',
}: {
  isChecked: boolean
  label: string
  isLocked?: boolean
  /** The task's stored assignee, named in the tooltip of a locked box. */
  ownerId: UserId
  onToggle: () => void
  shape?: 'box' | 'circle'
  className?: string
}) {
  const lockedTitle = isLocked ? readOnlyTaskTitle(ownerId) : undefined
  return (
    // The wrapper repeats the tooltip: some browsers show none over a disabled button.
    <span title={lockedTitle} className={`flex shrink-0 ${className}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={isChecked}
        aria-label={label}
        disabled={isLocked}
        title={lockedTitle}
        onClick={onToggle}
        className={`flex size-full items-center justify-center rounded-lg transition-colors ${
          isLocked
            ? 'cursor-not-allowed opacity-50'
            : shape === 'circle'
              ? 'text-slate-400 hover:bg-slate-100 hover:text-emerald-600'
              : ''
        } ${shape === 'circle' && isLocked ? 'text-slate-400' : ''}`}
      >
        {shape === 'circle' ? (
          isChecked ? (
            <CheckCircle2 aria-hidden className="size-5 text-emerald-600" />
          ) : (
            <Circle aria-hidden className="size-5" />
          )
        ) : (
          <span
            className={`flex size-5 items-center justify-center rounded-md border transition-colors ${
              isChecked
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : `border-slate-300 bg-white ${isLocked ? '' : 'hover:border-indigo-500'}`
            }`}
          >
            {isChecked && <Check aria-hidden className="size-3.5" strokeWidth={3} />}
          </span>
        )}
      </button>
    </span>
  )
}
