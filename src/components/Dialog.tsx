import { X } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useOverlay } from '../hooks/useOverlay'

/**
 * Overlay shells. Both render in a portal, close on Escape and backdrop click, trap focus and lock page scroll.
 * `<JalaliDatePicker />` opens in its own portal above them, so it is never clipped by their scrolling body.
 */

interface ShellProps {
  labelledBy: string
  /** Called for Escape, backdrop click and the close button. The caller decides whether to really close. */
  onRequestClose: () => void
  maxWidthClass?: string
  children: ReactNode
}

/** Centered dialog on larger screens, bottom sheet on phones. */
export function Modal({ labelledBy, onRequestClose, maxWidthClass = 'sm:max-w-lg', children }: ShellProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  useOverlay(panelRef, { onClose: onRequestClose, lockScroll: true })

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div
        aria-hidden
        onClick={onRequestClose}
        className="absolute inset-0 bg-backdrop backdrop-blur-[2px] motion-safe:animate-fade-in"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl border border-edge-strong bg-elevated text-ink shadow-elevated motion-safe:animate-sheet-in ${maxWidthClass} sm:rounded-xl sm:motion-safe:animate-modal-in`}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** Full-height panel that slides in from the inline end edge. Full width on phones. */
export function SlideOver({ labelledBy, onRequestClose, children }: ShellProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  useOverlay(panelRef, { onClose: onRequestClose, lockScroll: true })

  return createPortal(
    <div className="fixed inset-0 z-40">
      <div
        aria-hidden
        onClick={onRequestClose}
        className="absolute inset-0 bg-backdrop backdrop-blur-[2px] motion-safe:animate-fade-in"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="absolute inset-y-0 end-0 flex w-full flex-col border-s border-edge-strong bg-elevated text-ink shadow-elevated motion-safe:animate-drawer-in sm:max-w-xl"
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** Title row with a close button, shared by both shells. */
export function DialogHeader({
  titleId,
  title,
  subtitle,
  onClose,
}: {
  titleId: string
  title: string
  subtitle?: ReactNode
  onClose: () => void
}) {
  return (
    <div className="flex items-start gap-3 border-b border-edge px-5 py-4">
      <div className="min-w-0 flex-1">
        <h2 id={titleId} className="text-base font-semibold text-ink">
          {title}
        </h2>
        {subtitle && <div className="mt-0.5 text-xs text-ink-muted">{subtitle}</div>}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="بستن"
        className="-me-2 -mt-1 flex size-10 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-[background-color,color] duration-150 hover:bg-hover hover:text-ink"
      >
        <X aria-hidden className="size-4.5" />
      </button>
    </div>
  )
}
