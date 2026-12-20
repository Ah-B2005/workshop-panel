import { Check } from 'lucide-react'
import { useId } from 'react'
import { TEAM } from '../constants/team'
import { useApp, useCurrentUser } from '../context/useApp'
import type { UserId } from '../types'
import { UserAvatar } from './UserAvatar'

/** Local testing aid: switch perspective between the three members without the passcode. Dark surfaces only. */
export function UserSwitcher({ onSwitch }: { onSwitch?: (userId: UserId) => void }) {
  const { switchUser } = useApp()
  const currentUser = useCurrentUser()
  const titleId = useId()

  return (
    <div role="group" aria-labelledby={titleId}>
      <p id={titleId} className="px-2 pb-1 text-xs font-medium text-slate-400">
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
                className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-start text-sm sm:min-h-10 ${
                  isCurrent
                    ? 'bg-indigo-500/15 font-semibold text-white ring-1 ring-indigo-400/25'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <UserAvatar user={user} size="sm" tone="dark" isDecorative />
                <span className="flex-1 truncate">{user.name}</span>
                {isCurrent && <Check aria-hidden className="size-4 text-indigo-300" />}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
