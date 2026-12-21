import { ExternalLink } from 'lucide-react'
import { PLATFORM_LABELS } from '../../constants/labels'
import type { ContentItem } from '../../types'
import { getContentPlatforms, getPublishLinks, isStoryPlatform, safeHref } from '../../utils/contentWorkflow'
import { EXTERNAL_LINK_PROPS } from '../../utils/url'

/**
 * A card's platforms as small badges, the same on the board, the list, the archive and the analytics tab
 * (`getContentPlatforms`: valid, each once, in one order). Instagram on the light track reads as a story.
 */
export function PlatformBadges({ item }: { item: Pick<ContentItem, 'track' | 'platforms'> }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {getContentPlatforms(item).map((platform) => (
        <span
          key={platform}
          className="inline-flex items-center rounded-md bg-subtle px-1.5 py-0.5 text-[11px] leading-4 font-medium text-ink-secondary"
        >
          {PLATFORM_LABELS[platform]}
          {isStoryPlatform(item, platform) && <span className="ms-1 text-ink-muted">(استوری)</span>}
        </span>
      ))}
    </span>
  )
}

/**
 * One external link as a compact chip. Renders nothing unless the value is a safe address, so a damaged
 * stored link never becomes an `href`. `relative z-10` keeps it clickable above a card's full-card button.
 */
export function LinkChip({ url, label, accessibleLabel }: { url: string | undefined; label: string; accessibleLabel?: string }) {
  const href = safeHref(url)
  if (!href) return null
  return (
    <a
      href={href}
      {...EXTERNAL_LINK_PROPS}
      aria-label={accessibleLabel ?? `باز کردن ${label}`}
      className="relative z-10 inline-flex min-h-8 items-center gap-1 rounded-full border border-accent-border bg-surface px-2.5 text-xs font-medium text-tone-cobalt-text transition-colors hover:bg-accent-soft hover:text-tone-cobalt-text"
    >
      <ExternalLink aria-hidden className="size-3" />
      {label}
    </a>
  )
}

/** The publish link of every platform of the card that has one, as chips named after the platform. */
export function PublishLinkChips({ item }: { item: ContentItem }) {
  const links = getPublishLinks(item)
  if (links.length === 0) return null
  return (
    <span className="flex flex-wrap gap-1.5">
      {links.map(({ platform, url }) => (
        <LinkChip
          key={platform}
          url={url}
          label={PLATFORM_LABELS[platform]}
          accessibleLabel={`باز کردن پست ${PLATFORM_LABELS[platform]}: ${item.title}`}
        />
      ))}
    </span>
  )
}
