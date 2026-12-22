import { ArrowLeft, CircleAlert, Eye, EyeOff, LoaderCircle, Lock, Mail } from 'lucide-react'
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { BrandMark } from '../components/BrandMark'
import { ThemeToggle } from '../components/ThemeToggle'
import { UserAvatar } from '../components/UserAvatar'
import { VersionLabel } from '../components/VersionLabel'
import { APP_NAME } from '../constants/labels'
import { TEAM } from '../constants/team'
import { useApp } from '../context/useApp'
import { useSpotlight } from '../hooks/useSpotlight'
import { DEMO_PASSCODE } from '../services/session'
import type { UserId } from '../types'
import { toEnglishDigits, toPersianDigits } from '../utils/format'

const MAX_PASSCODE_LENGTH = 8

type LoginError = 'no_member' | 'wrong_passcode'

const ERROR_MESSAGES: Record<LoginError, string> = {
  no_member: 'ابتدا نام خود را انتخاب کنید.',
  wrong_passcode: 'رمز ورود درست نیست.',
}

/** Per-member chromatic atmosphere cross-faded strictly via opacity for zero snap. */
const MEMBER_AURA: Record<UserId, string> = {
  beik: 'bg-[radial-gradient(ellipse_56%_56%_at_50%_50%,rgba(59,130,246,0.22),transparent_72%)] dark:bg-[radial-gradient(ellipse_56%_56%_at_50%_50%,rgba(96,165,250,0.26),transparent_72%)]',
  davari:
    'bg-[radial-gradient(ellipse_56%_56%_at_50%_50%,rgba(16,185,129,0.2),transparent_72%)] dark:bg-[radial-gradient(ellipse_56%_56%_at_50%_50%,rgba(52,211,153,0.24),transparent_72%)]',
  jahangiri:
    'bg-[radial-gradient(ellipse_56%_56%_at_50%_50%,rgba(217,119,6,0.18),transparent_72%)] dark:bg-[radial-gradient(ellipse_56%_56%_at_50%_50%,rgba(245,188,66,0.2),transparent_72%)]',
}

const MEMBER_CARD_ACTIVE: Record<UserId, string> = {
  beik: 'has-checked:border-tone-cobalt-border has-checked:bg-tone-cobalt-bg/75',
  davari: 'has-checked:border-tone-emerald-border has-checked:bg-tone-emerald-bg/75',
  jahangiri: 'has-checked:border-tone-amber-border has-checked:bg-tone-amber-bg/75',
}

const MEMBER_DOT_ACTIVE: Record<UserId, string> = {
  beik: 'bg-tone-cobalt-dot shadow-[0_0_10px_var(--tone-cobalt-dot)]',
  davari: 'bg-tone-emerald-dot shadow-[0_0_10px_var(--tone-emerald-dot)]',
  jahangiri: 'bg-tone-amber-dot shadow-[0_0_10px_var(--tone-amber-dot)]',
}

const MEMBER_INPUT_FOCUS: Record<UserId, string> = {
  beik: 'focus:border-tone-cobalt-dot focus:ring-tone-cobalt-border',
  davari: 'focus:border-tone-emerald-dot focus:ring-tone-emerald-border',
  jahangiri: 'focus:border-tone-amber-dot focus:ring-tone-amber-border',
}

const MEMBER_SCULPTURE_STROKE: Record<UserId, string> = {
  beik: 'var(--tone-cobalt-dot)',
  davari: 'var(--tone-emerald-dot)',
  jahangiri: 'var(--tone-amber-dot)',
}

/** Deterministic concentric organic G-Code / Slicer topographic contour rings. */
function buildContourPaths(): string[] {
  const cx = 720
  const cy = 450
  const paths: string[] = []
  for (let ring = 1; ring <= 14; ring++) {
    const baseRx = 140 + ring * 52
    const baseRy = 100 + ring * 36
    const wobble = 10 + ring * 2.4
    const phase = ring * 0.42
    const steps = 72
    const pts: string[] = []
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2
      const mod =
        Math.sin(a * 3 + phase) * wobble +
        Math.cos(a * 5 - phase * 0.7) * (wobble * 0.45)
      const x = cx + Math.cos(a) * (baseRx + mod)
      const y = cy + Math.sin(a) * (baseRy + mod * 0.72)
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    }
    paths.push(`${pts.join(' ')}Z`)
  }
  return paths
}

/** Pure-SVG parametric twisted torus / geodesic mesh rendered behind the frosted login console. */
function buildWireframeMesh(): string[] {
  const cx = 360
  const cy = 360
  const lines: string[] = []
  const count = 24
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2
    const rx = 250
    const ry = 92
    const rotDeg = (angle * 180) / Math.PI
    // Twisted ellipse approximated as SVG path for clean rotating wireframe depth
    const pts: string[] = []
    const segs = 40
    for (let j = 0; j < segs; j++) {
      const t = (j / segs) * Math.PI * 2
      const ox = Math.cos(t) * rx
      const oy = Math.sin(t) * ry
      const cosA = Math.cos((rotDeg * Math.PI) / 180)
      const sinA = Math.sin((rotDeg * Math.PI) / 180)
      const x = cx + (ox * cosA - oy * sinA) * 0.88 + Math.cos(angle) * 34
      const y = cy + (ox * sinA + oy * cosA) * 0.88 + Math.sin(angle) * 34
      pts.push(`${j === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    }
    lines.push(`${pts.join(' ')}Z`)
  }
  return lines
}

/**
 * Unified Full-Bleed Living Login Stage:
 * - Layer 1: Full-viewport G-Code / Slicer topographic contours + 3 opacity-crossfaded member aura layers.
 * - Layer 2: Rotating 45s parametric wireframe sculpture + whisper-quiet vertical optical laser scan line.
 * - Layer 3: Centered frosted login console with pre-selected `بیک‌محمدلو`, brand lockup, engineered password field,
 *   tactile RTL-aligned login CTA, borderless demo hint, and centered footer version label.
 */
export function LoginView() {
  const { signIn, signInWithEmail, isCloudAuth } = useApp()
  const spotlight = useSpotlight()
  const id = useId()
  const uid = id.replace(/:/g, '')
  const [userId, setUserId] = useState<UserId>('beik')
  const [email, setEmail] = useState('')
  const [passcode, setPasscode] = useState('')
  const [showPasscode, setShowPasscode] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const contours = useMemo(() => buildContourPaths(), [])
  const wireframe = useMemo(() => buildWireframeMesh(), [])

  useEffect(() => {
    document.title = `ورود | ${APP_NAME}`
  }, [])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isCloudAuth) {
      if (!email.trim() || !passcode) {
        setError('ایمیل و رمز عبور را وارد کنید.')
        return
      }
      setIsSubmitting(true)
      setError(null)
      try {
        const result = await signInWithEmail(email, passcode)
        if (!result.ok) {
          setError(result.error)
          setPasscode('')
        }
      } finally {
        setIsSubmitting(false)
      }
      return
    }
    if (!userId) {
      setError(ERROR_MESSAGES.no_member)
      return
    }
    if (!signIn(userId, passcode)) {
      setError(ERROR_MESSAGES.wrong_passcode)
      setPasscode('')
    }
  }

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-canvas px-4 py-10 text-ink">
      {/* Layer 1A: Full-bleed G-Code / Slicer topographic contour backdrop */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full opacity-[0.58] dark:opacity-[0.5]"
      >
        <g fill="none" stroke="var(--motif-stroke)" strokeWidth="0.8">
          {contours.map((d, idx) => (
            <path
              key={idx}
              d={d}
              strokeOpacity={Math.max(0.11, 0.42 - idx * 0.02)}
            />
          ))}
        </g>
      </svg>

      {/* Layer 1B: 3 stacked opacity-only member chromatic aura layers (zero gradient snap) */}
      {TEAM.map((member) => (
        <div
          key={member.id}
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 transition-opacity duration-500 ${MEMBER_AURA[member.id]} ${
            userId === member.id ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ))}

      {/* Layer 2: Mid-ground enlarged 45s rotating parametric wireframe sculpture + optical laser scan */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden"
      >
        <div className="relative h-[min(88vmin,780px)] w-[min(88vmin,780px)]">
          <svg viewBox="0 0 720 720" fill="none" className="h-full w-full overflow-visible">
            <defs>
              <linearGradient id={`${uid}-laser`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={MEMBER_SCULPTURE_STROKE[userId]} stopOpacity="0" />
                <stop offset="50%" stopColor={MEMBER_SCULPTURE_STROKE[userId]} stopOpacity="0.75" />
                <stop offset="100%" stopColor={MEMBER_SCULPTURE_STROKE[userId]} stopOpacity="0" />
              </linearGradient>
              <radialGradient id={`${uid}-mask`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="white" stopOpacity="0.32" />
                <stop offset="72%" stopColor="white" stopOpacity="0.98" />
                <stop offset="100%" stopColor="white" stopOpacity="0" />
              </radialGradient>
              <mask id={`${uid}-wire-mask`}>
                <circle cx="360" cy="360" r="356" fill={`url(#${uid}-mask)`} />
              </mask>
            </defs>
            <g mask={`url(#${uid}-wire-mask)`}>
              <g className="login-sculpture-spin">
                {wireframe.map((d, idx) => (
                  <path
                    key={idx}
                    d={d}
                    stroke={MEMBER_SCULPTURE_STROKE[userId]}
                    strokeWidth={idx % 3 === 0 ? '1.1' : '0.7'}
                    strokeOpacity={idx % 3 === 0 ? '0.46' : '0.26'}
                    style={{ transition: 'stroke 500ms ease' }}
                  />
                ))}
              </g>
            </g>
          </svg>
          {/* Widened optical vertical laser scan line matching enlarged sculpture */}
          <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-center">
            <span
              className="login-scan-line h-px w-[min(82vmin,720px)]"
              style={{
                background: `linear-gradient(90deg, transparent 0%, ${MEMBER_SCULPTURE_STROKE[userId]} 50%, transparent 100%)`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Theme toggle neatly pinned in the top-end corner */}
      <div className="fixed top-4 end-4 z-20">
        <ThemeToggle variant="icon" />
      </div>

      {/* Layer 3: Centered Brand Lockup + Frosted Login Console */}
      <div className="relative z-10 w-full max-w-[420px] animate-card-in">
        <div className="mb-5 flex justify-center">
          <BrandMark />
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          {...spotlight}
          className="spotlight-surface overflow-hidden rounded-xl border border-edge-strong bg-elevated/72 p-5 shadow-elevated backdrop-blur-xl sm:p-7"
        >
          <div className="relative z-[1]">
            <div className="text-center">
              <h1 className="text-xl font-semibold text-ink">ورود به پنل</h1>
              <p className="mt-1 text-xs leading-6 text-ink-muted">
                {isCloudAuth
                  ? 'با ایمیل و رمز عبور حساب خود وارد شوید.'
                  : 'نام خود را انتخاب کنید و رمز ورود را بزنید.'}
              </p>
            </div>

            {isCloudAuth ? (
              <div className="mt-5">
                <label htmlFor={`${id}-email`} className="mb-1.5 block text-xs font-medium text-ink-secondary">
                  ایمیل
                </label>
                <div className="relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
                  />
                  <input
                    id={`${id}-email`}
                    type="email"
                    autoComplete="email"
                    dir="ltr"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value)
                      setError(null)
                    }}
                    disabled={isSubmitting}
                    className={`min-h-12 w-full rounded-lg border border-input-border bg-input ps-10 pe-3 text-sm font-medium text-ink transition-[border-color,box-shadow,background-color] duration-150 outline-none placeholder:text-ink-muted/75 hover:border-input-border-hover focus:ring-2 focus:outline-none focus-visible:outline-none ${MEMBER_INPUT_FOCUS.beik}`}
                    placeholder="نشانی ایمیل ثبت‌شده"
                  />
                </div>
              </div>
            ) : (
              <fieldset className="mt-5">
                <legend className="mb-2 text-xs font-medium text-ink-secondary">ورود به عنوان</legend>
                <div className="space-y-2">
                  {TEAM.map((user) => {
                    const isSelected = userId === user.id
                    return (
                      <label
                        key={user.id}
                        className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-edge bg-surface/85 px-3 py-2 transition-[background-color,border-color,box-shadow,transform] duration-200 hover:border-edge-strong hover:bg-subtle active:scale-[0.99] has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${MEMBER_CARD_ACTIVE[user.id]}`}
                      >
                        <input
                          type="radio"
                          name="member"
                          value={user.id}
                          checked={isSelected}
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
                          <span id={`${id}-${user.id}-name`} className="block text-sm font-semibold text-ink">
                            {user.name}
                          </span>
                          <span id={`${id}-${user.id}-focus`} className="block truncate text-xs text-ink-muted">
                            {user.focus}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className={`size-2.5 shrink-0 rounded-full transition-[background-color,box-shadow,transform] duration-200 ${
                            isSelected
                              ? `scale-110 ${MEMBER_DOT_ACTIVE[user.id]}`
                              : 'border border-edge-strong bg-transparent'
                          }`}
                        />
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )}

            <label htmlFor={`${id}-passcode`} className="mt-5 mb-1.5 block text-xs font-medium text-ink-secondary">
              {isCloudAuth ? 'رمز عبور' : 'رمز ورود'}
            </label>
            <div className="relative">
              <Lock
                aria-hidden="true"
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
              />
              <input
                id={`${id}-passcode`}
                type={showPasscode ? 'text' : 'password'}
                inputMode={isCloudAuth ? undefined : 'numeric'}
                autoComplete={isCloudAuth ? 'current-password' : 'off'}
                dir="ltr"
                value={isCloudAuth ? passcode : showPasscode ? toPersianDigits(passcode) : passcode}
                onChange={(event) => {
                  setPasscode(
                    isCloudAuth
                      ? event.target.value
                      : toEnglishDigits(event.target.value).replace(/\D/g, '').slice(0, MAX_PASSCODE_LENGTH),
                  )
                  setError(null)
                }}
                disabled={isSubmitting}
                aria-invalid={Boolean(error)}
                aria-describedby={isCloudAuth ? undefined : `${id}-hint`}
                className={`min-h-12 w-full rounded-lg border border-input-border bg-input px-10 text-sm font-medium text-ink transition-[border-color,box-shadow,background-color] duration-150 outline-none placeholder:text-ink-muted/75 hover:border-input-border-hover focus:ring-2 focus:outline-none focus-visible:outline-none ${
                  isCloudAuth ? 'text-start' : 'text-center text-lg tabular-nums'
                } ${MEMBER_INPUT_FOCUS[userId]}`}
                placeholder={isCloudAuth ? 'رمز عبور حساب' : '••••'}
              />
              <button
                type="button"
                onClick={() => setShowPasscode((prev) => !prev)}
                aria-label={showPasscode ? 'مخفی کردن رمز ورود' : 'نمایش رمز ورود'}
                className="absolute end-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-[background-color,color] duration-150 hover:bg-hover hover:text-ink"
              >
                {showPasscode ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
              </button>
            </div>

            {error && (
              <p
                role="alert"
                className="mt-3 flex items-center gap-2 rounded-lg border border-tone-crimson-border bg-tone-crimson-bg px-3 py-2 text-xs font-medium text-tone-crimson-text"
              >
                <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="login-cta-sheen group relative mt-5 flex min-h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-lg bg-cta text-sm font-semibold text-cta-ink shadow-cta transition-[background-color,transform] duration-150 hover:bg-cta-hover active:scale-[0.98] disabled:opacity-70"
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
                  <span>در حال ورود…</span>
                </>
              ) : (
                <>
                  <span>ورود</span>
                  <ArrowLeft
                    aria-hidden="true"
                    className="size-4 transition-transform duration-200 group-hover:-translate-x-1"
                  />
                </>
              )}
            </button>
          </div>
        </form>

        {/* Quiet borderless demo hint below the frosted card (local mode only) */}
        {!isCloudAuth && (
          <p id={`${id}-hint`} className="mt-4 text-center text-xs leading-6 text-ink-muted">
            نسخه آزمایشی محلی: رمز ورود هر سه نفر{' '}
            <strong className="font-semibold text-ink-secondary tabular-nums">
              {toPersianDigits(DEMO_PASSCODE)}
            </strong>{' '}
            است. پیش از استفاده واقعی، ورود امن جایگزین می‌شود.
          </p>
        )}
      </div>

      {/* Subtle centered footer version label */}
      <footer className="relative z-10 mt-6 flex justify-center">
        <VersionLabel className="text-ink-muted" />
      </footer>
    </main>
  )
}
