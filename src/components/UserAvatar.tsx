import type { ReactNode } from 'react'
import type { User, UserId } from '../types'

/**
 * Each member's geometric emblem, the same treatment for all three: a sphere with its equator and a meridian
 * (sky), an isometric cube (emerald) and a prism (amber). Plain geometry, recognition only: none of them says
 * anything about a role or a rank.
 */

/** `default` on white cards, `dark` on the slate sidebar and drawer, `inverted` on a solid indigo button. */
export type AvatarTone = 'default' | 'dark' | 'inverted'

const SIZES = {
  sm: { box: 'size-7', icon: 'size-4' },
  md: { box: 'size-9', icon: 'size-5' },
}

const TONES: Record<AvatarTone, Record<UserId, string>> = {
  default: {
    beik: 'bg-sky-50 text-sky-600 ring-sky-200',
    davari: 'bg-emerald-50 text-emerald-600 ring-emerald-200',
    jahangiri: 'bg-amber-50 text-amber-600 ring-amber-200',
  },
  dark: {
    beik: 'bg-sky-400/10 text-sky-300 ring-sky-400/30',
    davari: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30',
    jahangiri: 'bg-amber-400/10 text-amber-300 ring-amber-400/30',
  },
  inverted: {
    beik: 'bg-white text-sky-600 ring-white/70',
    davari: 'bg-white text-emerald-600 ring-white/70',
    jahangiri: 'bg-white text-amber-600 ring-white/70',
  },
}

/** Outline in the member's colour, one tinted facet for depth. 24×24, drawn with `currentColor`. */
const EMBLEMS: Record<UserId, ReactNode> = {
  // Sphere: a soft fill, one lit lune between the meridian and the rim, the equator and a meridian.
  beik: (
    <>
      <circle cx="12" cy="12" r="8.75" fill="currentColor" fillOpacity={0.12} stroke="none" />
      <path d="M12 3.25a8.75 8.75 0 0 1 0 17.5a3.75 8.75 0 0 0 0-17.5z" fill="currentColor" fillOpacity={0.3} stroke="none" />
      <circle cx="12" cy="12" r="8.75" />
      <ellipse cx="12" cy="12" rx="8.75" ry="3.25" />
      <ellipse cx="12" cy="12" rx="3.75" ry="8.75" />
    </>
  ),
  // Isometric cube: a hexagon with three faces.
  davari: (
    <>
      <path d="M12 2.75 20.25 7.5 12 12.25 3.75 7.5z" fill="currentColor" fillOpacity={0.3} stroke="none" />
      <path d="M12 12.25 20.25 7.5v9L12 21.25z" fill="currentColor" fillOpacity={0.12} stroke="none" />
      <path d="M12 2.75 20.25 7.5v9L12 21.25 3.75 16.5v-9z" />
      <path d="M3.75 7.5 12 12.25l8.25-4.75M12 12.25v9" />
    </>
  ),
  // Prism: a triangle with a lit side face.
  jahangiri: (
    <>
      <path d="M12 3.25 21.25 19.5H14.5z" fill="currentColor" fillOpacity={0.3} stroke="none" />
      <path d="M12 3.25 21.25 19.5H2.75z" />
      <path d="M12 3.25 14.5 19.5" />
    </>
  ),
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
  /**
   * The member's name is printed right next to the emblem: the hover title stays, but screen readers skip the
   * badge so they do not read the name twice. Without it the badge is an image named after the member.
   */
  isDecorative?: boolean
}) {
  const { box, icon } = SIZES[size]
  return (
    <span
      title={user.name}
      aria-label={user.name}
      {...(isDecorative ? { 'aria-hidden': true } : { role: 'img' })}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${box} ${TONES[tone][user.id]}`}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={icon}
      >
        {EMBLEMS[user.id]}
      </svg>
    </span>
  )
}
