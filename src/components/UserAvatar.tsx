import { useId } from 'react'
import type { User, UserId } from '../types'

/**
 * Sapphire Optical Kinetic Member Medallions (zero heavy SVG blur filters, 60fps safe):
 * - sphere (بیک‌محمدلو): Sapphire Gyro-Aperture inside a deep sapphire cabochon chamber
 * - cube (داوری): Emerald Gyro-Lattice suspending a bright faceted crystal core inside a thin wireframe cube
 * - prism (جهانگیری): Champagne Refractive Prism catching an incoming white light ray and refracting gold
 *
 * Every gradient/clipPath ID uses `React.useId()` so repeated renders never collide.
 * Idle animations sit on outer `<g>` (`>=32px` hero sizes only) and hover transforms on inner nested `<g>`
 * so continuous motion and pointer interaction compose seamlessly with zero snap-back.
 */
export type AvatarTone = 'default' | 'dark' | 'inverted'

const SIZES = {
  xs: { box: 'size-5', icon: 'size-[14px]', isHero: false },
  sm: { box: 'size-7', icon: 'size-[18px]', isHero: false },
  md: { box: 'size-9', icon: 'size-[24px]', isHero: true },
}

const TONES: Record<AvatarTone, Record<UserId, string>> = {
  default: {
    beik: 'sky-medallion',
    davari: 'emerald-medallion',
    jahangiri: 'amber-medallion',
  },
  dark: {
    beik: 'sky-medallion',
    davari: 'emerald-medallion',
    jahangiri: 'amber-medallion',
  },
  inverted: {
    beik: 'sky-medallion',
    davari: 'emerald-medallion',
    jahangiri: 'amber-medallion',
  },
}

const VESSEL_BG: Record<UserId, string> = {
  beik: 'bg-[radial-gradient(circle_at_34%_26%,#1e40af_0%,#122558_58%,#09132e_100%)]',
  davari: 'bg-[radial-gradient(circle_at_34%_26%,#047857_0%,#064436_58%,#031f18_100%)]',
  jahangiri: 'bg-[radial-gradient(circle_at_34%_26%,#6b4e1e_0%,#3b2a10_58%,#1d1407_100%)]',
}

function renderInstrument(userId: UserId, uid: string, isHero: boolean) {
  const EMBLEMS = {
    // Sphere: Sapphire Gyro-Aperture with optical core and two angled orbital calibration rings.
    beik: (
      <>
        <defs>
          <radialGradient id={`${uid}-core`} cx="36%" cy="30%" r="65%">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="45%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#1e3a8a" />
          </radialGradient>
        </defs>
        <g className={isHero ? 'medallion-idle-pulse' : undefined}>
          <g className="medallion-hover-inner">
            <g stroke="#dbeafe" strokeOpacity={0.5} strokeWidth={0.85}>
              <circle cx="12" cy="12" r="8.75" />
            </g>
            <circle cx="12" cy="12" r="4.4" fill={`url(#${uid}-core)`} stroke="none" />
            <circle cx="10.6" cy="10.4" r="1.05" fill="#ffffff" fillOpacity={0.7} stroke="none" />
          </g>
        </g>
        <g className={isHero ? 'medallion-idle-gyro' : undefined}>
          <g className="medallion-hover-outer">
            <g transform="rotate(-28 12 12)" stroke="#eff6ff" strokeWidth={1.05} strokeOpacity={0.88}>
              <ellipse cx="12" cy="12" rx="8.75" ry="3.25" />
            </g>
            <g transform="rotate(26 12 12)" stroke="#bfdbfe" strokeWidth={0.9} strokeOpacity={0.68}>
              <ellipse cx="12" cy="12" rx="3.75" ry="8.75" />
            </g>
          </g>
        </g>
      </>
    ),
    // Isometric cube: Emerald Gyro-Lattice suspending a bright faceted crystal core with vertex nodes.
    davari: (
      <>
        <defs>
          <linearGradient id={`${uid}-core-top`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ecfdf5" />
            <stop offset="100%" stopColor="#6ee7b7" />
          </linearGradient>
          <linearGradient id={`${uid}-core-side`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
        </defs>
        <g className="medallion-hover-lattice">
          <path
            d="M12 2.9 20.1 7.6v8.8L12 21.1 3.9 16.4V7.6Z"
            stroke="#d1fae5"
            strokeOpacity={0.88}
            strokeWidth={1.1}
            strokeLinejoin="round"
          />
          <path
            d="M3.9 7.6 12 12.2l8.1-4.6M12 12.2v8.9"
            stroke="#a7f3d0"
            strokeOpacity={0.48}
            strokeWidth={0.85}
          />
          {/* Pinpoint vertex nodes */}
          <circle cx="12" cy="2.9" r="0.95" fill="#ecfdf5" stroke="none" />
          <circle cx="20.1" cy="7.6" r="0.8" fill="#a7f3d0" stroke="none" />
          <circle cx="3.9" cy="7.6" r="0.8" fill="#a7f3d0" stroke="none" />
          <circle cx="12" cy="21.1" r="0.8" fill="#6ee7b7" stroke="none" />
        </g>
        <g className={isHero ? 'medallion-idle-float' : undefined}>
          <path d="M12 7.2 15.8 11.4 12 13.4 8.2 11.4Z" fill={`url(#${uid}-core-top)`} stroke="none" />
          <path d="M8.2 11.4 12 13.4v3.4Z" fill={`url(#${uid}-core-side)`} stroke="none" />
          <path d="M15.8 11.4 12 13.4v3.4Z" fill="#059669" fillOpacity={0.9} stroke="none" />
        </g>
      </>
    ),
    // Prism: Hollow architectural wireframe faceted prism with delicate base rings & optical pinpoint core.
    jahangiri: (
      <>
        <defs>
          <radialGradient id={`${uid}-pin`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fef9e7" />
            <stop offset="100%" stopColor="#e5c07b" />
          </radialGradient>
        </defs>
        <g className={isHero ? 'medallion-idle-ray' : undefined}>
          <g className="medallion-hover-beam" opacity={0.58}>
            <ellipse cx="12" cy="17.2" rx="6.6" ry="2.1" stroke="#fde68a" strokeWidth={0.7} strokeOpacity={0.5} />
            <ellipse cx="12" cy="17.2" rx="3.4" ry="1.05" stroke="#fef3c7" strokeWidth={0.65} strokeOpacity={0.42} />
          </g>
        </g>
        <g className="medallion-hover-prism">
          {/* Hollow faceted prism wireframe matching cube line-weight */}
          <path
            d="M12 3.1 19.2 15.6 12 19.2 4.8 15.6Z"
            stroke="#fef3c7"
            strokeOpacity={0.9}
            strokeWidth={1.08}
            strokeLinejoin="round"
          />
          <path
            d="M12 3.1v16.1M4.8 15.6l7.2-2.2 7.2 2.2"
            stroke="#fde68a"
            strokeOpacity={0.48}
            strokeWidth={0.82}
          />
          <path d="M12 3.1 12 13.4" stroke="#fef9e7" strokeOpacity={0.62} strokeWidth={0.75} />
          {/* Tiny optical pinpoint core */}
          <circle cx="12" cy="12.2" r="1.45" fill={`url(#${uid}-pin)`} stroke="none" />
          {/* Pinpoint vertex nodes matching cube */}
          <circle cx="12" cy="3.1" r="0.9" fill="#fef9e7" stroke="none" />
          <circle cx="19.2" cy="15.6" r="0.78" fill="#fde68a" stroke="none" />
          <circle cx="4.8" cy="15.6" r="0.78" fill="#fde68a" stroke="none" />
        </g>
      </>
    ),
  }
  return EMBLEMS[userId]
}

export function UserAvatar({
  user,
  size = 'md',
  tone = 'default',
  isDecorative = false,
}: {
  user: User
  size?: keyof typeof SIZES
  tone?: AvatarTone
  isDecorative?: boolean
}) {
  const uid = useId().replace(/:/g, '')
  const { box, icon, isHero } = SIZES[size]
  void TONES[tone][user.id]

  return (
    <span
      title={user.name}
      aria-label={user.name}
      {...(isDecorative ? { 'aria-hidden': true } : { role: 'img' })}
      className={`medallion-vessel relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${box} ${VESSEL_BG[user.id]}`}
    >
      {/* Subtle top-edge glass specular crescent (dialed back for crisp optical read at 20-24px) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[18%] top-[7%] h-[24%] rounded-full bg-[linear-gradient(to_bottom,rgba(255,255,255,0.24),transparent)]"
      />
      {/* Diagonal crystal sheen sweep on hover */}
      <span
        aria-hidden="true"
        className="medallion-sheen pointer-events-none absolute inset-y-[-20%] w-[38%] bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.26),transparent)]"
      />
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`relative z-[1] ${icon}`}
      >
        {/* Subtle cardinal watchmaker calibration ticks (hero >=32px only) */}
        {isHero && (
          <g stroke="#ffffff" strokeOpacity={0.32} strokeWidth={0.75}>
            <path d="M12 0.8v1.5M12 21.7v1.5M0.8 12h1.5M21.7 12h1.5" />
          </g>
        )}
        {renderInstrument(user.id, uid, isHero)}
      </svg>
    </span>
  )
}
