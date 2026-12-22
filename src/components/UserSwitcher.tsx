import { Check } from 'lucide-react'
import { useId } from 'react'
import { TEAM } from '../constants/team'
import { useApp, useCurrentUser } from '../context/useApp'
import type { UserId } from '../types'
import { UserAvatar } from './UserAvatar'

/** Local testing aid: switch perspective between the three members without the passcode. */
export function UserSwitcher({ onSwitch }: { onSwitch?: (userId: UserId) => void }) {
  const { switchUser, isCloudAuth } = useApp()
  const currentUser = useCurrentUser()
  const titleId = useId()
  if (isCloudAuth) return null

  return (
    <div role="group" aria-labelledby={titleId}>
      <p id={titleId} className="px-2 pb-1 text-xs font-medium text-ink-muted">
        تعویض کاربر (آزمایشی)
      </p>
      <ul className="space-y-0.5">
        {TEAM.map((user) => {
          const isCurrent = user.id === currentUser.id
          return (
            <li key={user.id}>
              <button
                type="button"
                aria-pressed={isCurrent}
                onClick={() => {
                  if (!isCurrent) switchUser(user.id)
                  onSwitch?.(user.id)
                }}
                className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg border px-2 text-start text-sm transition-[background-color,color,border-color] duration-150 sm:min-h-10 ${
                  isCurrent
                    ? 'border-accent-border bg-accent-soft font-semibold text-ink'
                    : 'border-transparent text-ink-secondary hover:bg-hover hover:text-ink'
                }`}
              >
                <UserAvatar user={user} size="sm" isDecorative />
                <span className="flex-1 truncate">{user.name}</span>
                {isCurrent && <Check aria-hidden className="size-4 text-accent-text" />}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
