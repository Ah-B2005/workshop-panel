import { findUser } from '../constants/team'
import type { UserId } from '../types'
import { UserAvatar } from './UserAvatar'

interface MemberPickerProps<T extends UserId> {
  label: string
  options: readonly T[]
  value: T | null
  onChange: (value: T | null) => void
  /** Adds an option that clears the choice. */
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
      {!isLabelHidden && <p className="mb-1.5 text-sm font-medium text-slate-700">{label}</p>}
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
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border ps-1 pe-3 text-sm transition-colors disabled:cursor-not-allowed sm:min-h-9 ${
                isSelected
                  ? 'border-indigo-600 bg-indigo-600 font-medium text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 disabled:hover:bg-white'
              }`}
            >
              <UserAvatar user={user} size="sm" tone={isSelected ? 'inverted' : 'default'} isDecorative />
              {user.name}
            </button>
          )
        })}
        {noneLabel && (
          <button
            type="button"
            aria-pressed={value === null}
            onClick={() => onChange(null)}
            className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm transition-colors disabled:cursor-not-allowed sm:min-h-9 ${
              value === null
                ? 'border-indigo-600 bg-indigo-600 font-medium text-white shadow-xs'
                : 'border-dashed border-slate-300 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 disabled:opacity-60 disabled:hover:bg-white'
            }`}
          >
            {noneLabel}
          </button>
        )}
      </div>
    </div>
  )
}
