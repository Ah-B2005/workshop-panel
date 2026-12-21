import { Check, CheckCircle2, Circle } from 'lucide-react'
import type { UserId } from '../types'
import { readOnlyTaskTitle } from '../utils/permissions'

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
  ownerId: UserId
  onToggle: () => void
  shape?: 'box' | 'circle'
  className?: string
}) {
  const lockedTitle = isLocked ? readOnlyTaskTitle(ownerId) : undefined
  return (
    <span title={lockedTitle} className={`flex shrink-0 ${className}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={isChecked}
        aria-label={label}
        disabled={isLocked}
        title={lockedTitle}
        onClick={onToggle}
        className={`flex size-full items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 active:scale-[0.94] ${
          isLocked
            ? 'cursor-not-allowed opacity-45'
            : shape === 'circle'
              ? 'text-ink-muted hover:bg-hover hover:text-tone-emerald-dot'
              : ''
        } ${shape === 'circle' && isLocked ? 'text-ink-muted' : ''}`}
      >
        {shape === 'circle' ? (
          isChecked ? (
            <CheckCircle2 aria-hidden className="size-5 text-check-ink motion-safe:animate-check-pop" />
          ) : (
            <Circle aria-hidden className="size-5" />
          )
        ) : (
          <span
            className={`flex size-5 items-center justify-center rounded-md border transition-[background-color,border-color,color,transform] duration-150 ${
              isChecked
                ? 'border-check-border bg-check-bg text-check-ink motion-safe:animate-check-pop'
                : `border-edge-strong bg-input ${isLocked ? '' : 'hover:border-accent'}`
            }`}
          >
            {isChecked && <Check aria-hidden className="size-3.5" strokeWidth={2.75} />}
          </span>
        )}
      </button>
    </span>
  )
}
