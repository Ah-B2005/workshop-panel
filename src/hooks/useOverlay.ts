import { useEffect, useEffectEvent, type RefObject } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]'

/** Open overlays, oldest first. Only the last one reacts to the keyboard, so overlays can be nested. */
const openOverlays: symbol[] = []

// One page-wide scroll lock shared by every overlay that asks for it. Each overlay used to save and restore
// `overflow` itself, so two closing out of order (a drawer closed by a deep link while its date picker was
// open) left the page locked for good. The first lock saves the value and the last unlock puts it back.
let scrollLockCount = 0
let savedBodyOverflow = ''

function lockPageScroll(): void {
  if (scrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  scrollLockCount += 1
}

function unlockPageScroll(): void {
  if (scrollLockCount === 0) return
  scrollLockCount -= 1
  if (scrollLockCount === 0) document.body.style.overflow = savedBodyOverflow
}

/** Hidden controls (a closed `<details>`, `display: none`, a collapsed section) can't take focus. */
function isVisible(element: HTMLElement): boolean {
  return element.getClientRects().length > 0
}

interface OverlayOptions {
  onClose: () => void
  /** Stops the page behind a full-width sheet from scrolling. */
  lockScroll?: boolean
}

/**
 * Keyboard behaviour for popovers and sheets that are mounted only while open: moves focus inside
 * (to `[data-autofocus]` when present), keeps Tab inside, closes on Escape, and returns focus on close.
 */
export function useOverlay(
  ref: RefObject<HTMLElement | null>,
  { onClose, lockScroll = false }: OverlayOptions,
): void {
  const handleClose = useEffectEvent(onClose)

  useEffect(() => {
    const container = ref.current
    if (!container) return

    const overlay = Symbol('overlay')
    const previouslyFocused = document.activeElement
    openOverlays.push(overlay)

    const getFocusable = () =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => element.tabIndex >= 0 && isVisible(element),
      )

    const initialTarget =
      container.querySelector<HTMLElement>('[data-autofocus]') ?? getFocusable()[0]
    initialTarget?.focus({ preventScroll: true })

    const handleKeyDown = (event: KeyboardEvent) => {
      if (openOverlays.at(-1) !== overlay) return

      if (event.key === 'Escape') {
        event.preventDefault()
        handleClose()
        return
      }
      if (event.key !== 'Tab') return

      const focusable = getFocusable()
      const first = focusable[0]
      const last = focusable.at(-1)
      if (!first || !last) return

      const active = document.activeElement
      const isOutside = !container.contains(active)
      if (event.shiftKey && (active === first || isOutside)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || isOutside)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    if (lockScroll) lockPageScroll()

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (lockScroll) unlockPageScroll()
      openOverlays.splice(openOverlays.indexOf(overlay), 1)

      // Skip when the user already moved focus somewhere else by clicking it.
      const active = document.activeElement
      const isFocusLost = !active || active === document.body || container.contains(active)
      if (isFocusLost && previouslyFocused instanceof HTMLElement) {
        previouslyFocused.focus({ preventScroll: true })
      }
    }
  }, [lockScroll, ref])
}
