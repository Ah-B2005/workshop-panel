import { CircleAlert, CircleCheck, X } from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from 'react'
import { ToastContext, type ToastContextValue, type ToastInput } from '../hooks/useToast'
import { createId } from '../utils/id'

interface ToastItem extends ToastInput {
  id: string
}

const MAX_VISIBLE = 3
const DURATION_MS = 4500
/** Toasts with a button stay longer so there is time to use it. */
const DURATION_WITH_ACTION_MS = 9000

/** Bottom-end notifications. On phones they sit above the bottom bar. */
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
  // Paused while hovered or focused, so a toast never vanishes under the pointer.
  const [isPaused, setIsPaused] = useState(false)
  const expire = useEffectEvent(onDismiss)

  useEffect(() => {
    if (isPaused) return
    const timer = window.setTimeout(
      () => expire(),
      toast.action ? DURATION_WITH_ACTION_MS : DURATION_MS,
    )
    return () => window.clearTimeout(timer)
  }, [isPaused, toast.action])

  const isError = toast.tone === 'error'
  const Icon = isError ? CircleAlert : CircleCheck

  return (
    <div
      role={isError ? 'alert' : 'status'}
      onPointerEnter={() => setIsPaused(true)}
      onPointerLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      className="pointer-events-auto flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-lg motion-safe:animate-toast-in"
    >
      <Icon
        aria-hidden
        className={`mt-0.5 size-5 shrink-0 ${isError ? 'text-rose-600' : 'text-emerald-600'}`}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-6 text-slate-800">{toast.message}</p>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              onDismiss()
              void toast.action?.onClick()
            }}
            className="mt-1.5 min-h-9 rounded-lg bg-indigo-50 px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="بستن اعلان"
        className="-m-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  )
}
