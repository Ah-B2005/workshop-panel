import { useCallback, type PointerEvent } from 'react'

/**
 * Zero-re-render cursor-reactive spotlight handlers (fine-pointer desktop only).
 * Writes `--spot-x`, `--spot-y`, and `--spot-opacity` directly to the element's inline style.
 */
export function useSpotlight() {
  const onPointerMove = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return
    const el = event.currentTarget
    const rect = el.getBoundingClientRect()
    el.style.setProperty('--spot-x', `${Math.round(event.clientX - rect.left)}px`)
    el.style.setProperty('--spot-y', `${Math.round(event.clientY - rect.top)}px`)
    el.style.setProperty('--spot-opacity', '1')
  }, [])

  const onPointerLeave = useCallback((event: PointerEvent<HTMLElement>) => {
    event.currentTarget.style.setProperty('--spot-opacity', '0')
  }, [])

  return { onPointerMove, onPointerLeave }
}
