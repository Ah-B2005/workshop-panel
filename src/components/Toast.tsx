import { CircleAlert, CircleCheck, X } from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from 'react'
import { ToastContext, type ToastContextValue, type ToastInput } from '../hooks/useToast'
import { createId } from '../utils/id'

interface ToastItem extends ToastInput {
  id: string
}

const MAX_VISIBLE = 3
const DURATION_MS = 4500
const DURATION_WITH_ACTION_MS = 9000

/** Bottom-end notifications with GPU auto-dismiss countdown bar (paused on hover/focus). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const value = useMemo<ToastContextValue>(() => {
    const show = (toast: ToastInput) =>
      setToasts((current) => [...current, { ...toast, id: createId() }].slice(-MAX_VISIBLE))
    return {
      show,
      success: (message, action) => show({ tone: 'success', message, action }),
      error: (message) => show({ tone: 'error', message }),
      clear: () => setToasts([]),
    }
  }, [])

  return (
    <ToastContext value={value}>
      {children}
      <section
        aria-label="اعلان‌ها"
        className="pointer-events-none fixed end-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[70] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 lg:end-6 lg:bottom-6"
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={() => dismiss(toast.id)} />
        ))}
      </section>
    </ToastContext>
  )
}

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  const [isPaused, setIsPaused] = useState(false)
  const expire = useEffectEvent(onDismiss)
  const durationMs = toast.action ? DURATION_WITH_ACTION_MS : DURATION_MS

  useEffect(() => {
    if (isPaused) return
    const timer = window.setTimeout(() => expire(), durationMs)
    return () => window.clearTimeout(timer)
  }, [isPaused, durationMs])

  const isError = toast.tone === 'error'
  const Icon = isError ? CircleAlert : CircleCheck

  return (
    <div
      role={isError ? 'alert' : 'status'}
      onPointerEnter={() => setIsPaused(true)}
      onPointerLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      className="pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-xl border border-edge-strong bg-elevated p-3 pb-3.5 text-ink shadow-elevated motion-safe:animate-toast-in"
    >
      <Icon
        aria-hidden
        className={`mt-0.5 size-5 shrink-0 ${isError ? 'text-tone-crimson-dot' : 'text-tone-emerald-dot'}`}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-6 text-ink">{toast.message}</p>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              onDismiss()
              void toast.action?.onClick()
            }}
            className="mt-1.5 min-h-9 rounded-lg border border-accent-border bg-accent-soft px-3 text-xs font-semibold text-accent-text transition-[background-color,transform] duration-150 hover:bg-accent-soft-hover active:scale-[0.98]"
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="بستن اعلان"
        className="-m-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-[background-color,color] duration-150 hover:bg-hover hover:text-ink"
      >
        <X aria-hidden className="size-4" />
      </button>
      <span
        aria-hidden
        className={`toast-countdown-bar pointer-events-none absolute inset-x-0 bottom-0 h-[2px] ${
          isError ? 'bg-tone-crimson-dot' : 'bg-accent'
        }`}
        style={{
          animationDuration: `${durationMs}ms`,
          animationPlayState: isPaused ? 'paused' : 'running',
        }}
      />
    </div>
  )
}
