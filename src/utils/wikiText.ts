import type { WikiArticle } from '../types'
import { normalizeExternalUrl } from './url'

/** How a پایگاه دانش article is shown and copied. Pure, so the card and the copied text agree. */

export type WikiBlock = { kind: 'paragraph'; text: string } | { kind: 'list'; items: string[] }

const BULLET = /^\s*[-•*]\s+/

/**
 * Lines starting with `- ` (or `•`) become one bullet list; blank lines separate paragraphs; other lines
 * stay paragraphs, so a script reads line by line.
 */
export function parseWikiBody(body: string): WikiBlock[] {
  const blocks: WikiBlock[] = []
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    if (BULLET.test(line)) {
      const text = line.replace(BULLET, '').trim()
      const last = blocks.at(-1)
      if (last?.kind === 'list') last.items.push(text)
      else blocks.push({ kind: 'list', items: [text] })
    } else {
      blocks.push({ kind: 'paragraph', text: line })
    }
  }
  return blocks
}

/** Links that are safe to open (http or https), with their labels. */
export function usableWikiLinks(article: Pick<WikiArticle, 'links'>): { id: string; label: string; href: string }[] {
  return article.links.flatMap((link) => {
    const href = normalizeExternalUrl(link.url)
    return href ? [{ id: link.id, label: link.label.trim() || href, href }] : []
  })
}

/** `کپی متن`: title, body as written, then each link as `عنوان: نشانی`. */
export function buildWikiCopyText(article: Pick<WikiArticle, 'title' | 'body' | 'links'>): string {
  const parts = [article.title.trim(), article.body.trim()].filter(Boolean)
  const links = usableWikiLinks(article).map((link) => `${link.label}: ${link.href}`)
  if (links.length > 0) parts.push(links.join('\n'))
  return parts.join('\n\n')
}
