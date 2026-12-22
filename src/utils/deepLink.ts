import { isAppRoute } from '../constants/navigation'
import type { AppRoute } from '../types'

export interface DeepLinkTarget {
  view: AppRoute
  id: string | null
}

const MAX_ID_LENGTH = 128

function sanitizeDeepLinkId(raw: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed.length > MAX_ID_LENGTH) return null
  // Reject ASCII control characters and angle brackets.
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i)
    if (code < 0x20 || code === 0x7f || code === 0x3c || code === 0x3e) return null
  }
  return trimmed
}

/**
 * Reads `?view=<tab>&id=<id>` from the URL query string using a strict `AppRoute` allowlist.
 * Safe for static subpath deployments (e.g. GitHub Pages `/workshop-panel/`).
 */
export function readDeepLinkFromSearch(search: string): DeepLinkTarget | null {
  if (!search) return null
  const params = new URLSearchParams(search)
  const rawView = params.get('view')?.trim().toLowerCase() ?? ''
  if (!isAppRoute(rawView)) return null
  return {
    view: rawView,
    id: sanitizeDeepLinkId(params.get('id')),
  }
}

/**
 * Strips query parameters while keeping the deployment pathname (e.g. `/workshop-panel/`),
 * sets the target hash route without creating a duplicate history entry, and notifies listeners.
 */
export function replaceWithRouteHash(route: AppRoute): void {
  const nextUrl = `${window.location.pathname}#/${route}`
  window.history.replaceState(null, '', nextUrl)
  window.dispatchEvent(new Event('hashchange'))
}
