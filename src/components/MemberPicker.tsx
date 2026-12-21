import { findUser } from '../constants/team'
import type { UserId } from '../types'
import { UserAvatar } from './UserAvatar'

interface MemberPickerProps<T extends UserId> {
  label: string
  options: readonly T[]
  value: T | null
  onChange: (value: T | null) => void
  noneLabel?: string
  isLabelHidden?: boolean
}

/** One-tap member choice with emblems. Every member is shown the same way. */
export function MemberPicker<T extends UserId>({
  label,
  options,
  value,
  onChange,
  noneLabel,
  isLabelHidden = false,
}: MemberPickerProps<T>) {
  return (
    <div role="group" aria-label={label}>
      {!isLabelHidden && <p className="mb-1.5 text-xs font-medium text-ink-secondary">{label}</p>}
      <div className="flex flex-wrap gap-1.5">
        {options.map((id) => {
          const user = findUser(id)
          if (!user) return null
          const isSelected = value === id
          return (
            <button
              key={id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onChange(id)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border ps-1 pe-3 text-sm transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.97] disabled:cursor-not-allowed sm:min-h-9 ${
                isSelected
                  ? 'border-accent bg-accent-soft font-semibold text-ink shadow-card'
                  : 'border-edge bg-surface text-ink-secondary hover:border-edge-strong hover:bg-subtle hover:text-ink disabled:opacity-60 disabled:hover:bg-surface'
              }`}
            >
              <UserAvatar user={user} size="sm" isDecorative />
              {user.name}
            </button>
          )
        })}
        {noneLabel && (
          <button
            type="button"
            aria-pressed={value === null}
            onClick={() => onChange(null)}
            className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.97] disabled:cursor-not-allowed sm:min-h-9 ${
              value === null
                ? 'border-accent-border bg-elevated font-semibold text-ink shadow-card'
                : 'border-dashed border-edge-strong bg-surface text-ink-muted hover:bg-subtle hover:text-ink disabled:opacity-60 disabled:hover:bg-surface'
            }`}
          >
            {noneLabel}
          </button>
        )}
      </div>
    </div>
  )
}
