import { CircleAlert, Info } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { BrandMark } from '../components/BrandMark'
import { UserAvatar } from '../components/UserAvatar'
import { TEAM } from '../constants/team'
import { useApp } from '../context/useApp'
import { DEMO_PASSCODE } from '../services/session'
import type { UserId } from '../types'
import { toEnglishDigits, toPersianDigits } from '../utils/format'

const MAX_PASSCODE_LENGTH = 8

type LoginError = 'no_member' | 'wrong_passcode'

const ERROR_MESSAGES: Record<LoginError, string> = {
  no_member: 'ابتدا نام خود را انتخاب کنید.',
  wrong_passcode: 'رمز ورود درست نیست.',
}

export function LoginView() {
  const { signIn } = useApp()
  const id = useId()
  const [userId, setUserId] = useState<UserId | null>(null)
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState<LoginError | null>(null)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!userId) {
      setError('no_member')
      return
    }
    if (!signIn(userId, passcode)) {
      setError('wrong_passcode')
      setPasscode('')
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <BrandMark variant="dark" />
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-2xl border border-slate-800 bg-white p-5 shadow-2xl shadow-slate-950/40 sm:p-6"
        >
          <h1 className="text-lg font-bold text-slate-900">ورود به پنل</h1>
          <p className="mt-1 text-sm text-slate-500">نام خود را انتخاب کنید و رمز ورود را بزنید.</p>

          <fieldset className="mt-5">
            <legend className="mb-2 text-sm font-medium text-slate-700">ورود به عنوان</legend>
            <div className="space-y-2">
              {TEAM.map((user) => (
                <label
                  key={user.id}
                  className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 hover:border-slate-300 has-checked:border-indigo-600 has-checked:bg-indigo-50 has-checked:ring-1 has-checked:ring-indigo-600 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-indigo-500"
                >
                  <input
                    type="radio"
                    name="member"
                    value={user.id}
                    checked={userId === user.id}
                    aria-labelledby={`${id}-${user.id}-name`}
                    aria-describedby={`${id}-${user.id}-focus`}
                    onChange={() => {
                      setUserId(user.id)
                      setError(null)
                    }}
                    className="sr-only"
                  />
                  <UserAvatar user={user} isDecorative />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span id={`${id}-${user.id}-name`} className="block text-sm font-semibold text-slate-900">
                      {user.name}
                    </span>
                    <span id={`${id}-${user.id}-focus`} className="block truncate text-xs text-slate-500">
                      {user.focus}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <label htmlFor={`${id}-passcode`} className="mt-5 mb-1.5 block text-sm font-medium text-slate-700">
            رمز ورود
          </label>
          <input
            id={`${id}-passcode`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            value={toPersianDigits(passcode)}
            onChange={(event) => {
              setPasscode(
                toEnglishDigits(event.target.value).replace(/\D/g, '').slice(0, MAX_PASSCODE_LENGTH),
              )
              setError(null)
            }}
            aria-invalid={error === 'wrong_passcode'}
            aria-describedby={`${id}-hint`}
            className="min-h-12 w-full rounded-lg border border-slate-200 bg-white px-3 text-center text-lg text-slate-900 tabular-nums transition-[border-color,box-shadow] outline-none placeholder:text-slate-300 hover:border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25 focus:outline-none focus-visible:outline-none"
            placeholder="••••"
          />

          {error && (
            <p role="alert" className="mt-3 flex items-center gap-1.5 text-sm text-rose-700">
              <CircleAlert aria-hidden className="size-4 shrink-0" />
              {ERROR_MESSAGES[error]}
            </p>
          )}

          <button
            type="submit"
            className="mt-5 min-h-12 w-full rounded-lg bg-indigo-600 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            ورود
          </button>

          <p
            id={`${id}-hint`}
            className="mt-4 flex items-start gap-2 rounded-lg bg-slate-100 px-3 py-2.5 text-xs leading-6 text-slate-700"
          >
            <Info aria-hidden className="mt-1 size-3.5 shrink-0" />
            <span>
              نسخه آزمایشی محلی: رمز ورود هر سه نفر{' '}
              <strong className="font-semibold">{toPersianDigits(DEMO_PASSCODE)}</strong> است. پیش از
              استفاده واقعی، ورود امن جایگزین می‌شود.
            </span>
          </p>
        </form>
      </div>
    </main>
  )
}
