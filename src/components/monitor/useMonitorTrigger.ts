import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { isPmMember } from '../../constants/team'
import type { User } from '../../types'

const TAPS_TO_OPEN = 5
const TAP_WINDOW_MS = 2500

/** Typing in a field never triggers anything. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target instanceof HTMLElement && target.isContentEditable) return true
  return target.closest('input, textarea, select, [contenteditable="true"]') !== null
}

function isShortcut(event: KeyboardEvent): boolean {
  if (event.code !== 'KeyP' || !event.altKey || event.metaKey) return false
  return (event.shiftKey && !event.ctrlKey) || (event.ctrlKey && !event.shiftKey)
}

/**
 * Open state of a view that exists only in memory: no route, no storage, no log. For anyone but the PM
 * every trigger is a silent no-op, and the browser keeps its own meaning of the keys. Switching member (or
 * signing out, which unmounts the shell) closes it.
 */
export function useMonitorTrigger(currentUser: User) {
  const [isOpen, setIsOpen] = useState(false)
  const [ownerId, setOwnerId] = useState(currentUser.id)
  const tapsRef = useRef({ count: 0, startedAt: 0 })

  if (ownerId !== currentUser.id) {
    setOwnerId(currentUser.id)
    setIsOpen(false)
  }

  const isAllowed = isPmMember(currentUser)

  /** Opens the view for the PM. Returns whether it did, so only then is the key press claimed. */
  const openFromShortcut = useEffectEvent((): boolean => {
    if (!isPmMember(currentUser)) return false
    tapsRef.current = { count: 0, startedAt: 0 }
    setIsOpen(true)
    return true
  })

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing || event.getModifierState?.('AltGraph')) return
      if (!isShortcut(event) || isTypingTarget(event.target) || isTypingTarget(document.activeElement)) return
      if (openFromShortcut()) event.preventDefault()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  /** One tap on the footer text. Returns true on the tap that opens the view. */
  const registerTap = (): boolean => {
    if (!isAllowed) return false
    const now = Date.now()
    const taps = tapsRef.current
    if (taps.count === 0 || now - taps.startedAt > TAP_WINDOW_MS) {
      tapsRef.current = { count: 1, startedAt: now }
      return false
    }
    taps.count += 1
    if (taps.count < TAPS_TO_OPEN) return false
    tapsRef.current = { count: 0, startedAt: 0 }
    setIsOpen(true)
    return true
  }

  return {
    isOpen: isAllowed && isOpen,
    close: () => setIsOpen(false),
    registerTap,
  }
}
