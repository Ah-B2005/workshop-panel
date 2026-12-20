import { createContext, useContext } from 'react'

export interface ToastAction {
  label: string
  onClick: () => void | Promise<void>
}

export interface ToastInput {
  tone: 'success' | 'error'
  message: string
  action?: ToastAction
}

export interface ToastContextValue {
  show: (toast: ToastInput) => void
  success: (message: string, action?: ToastAction) => void
  error: (message: string) => void
  /** Drops every toast, e.g. when the member switches: no undo outlives the member who acted. */
  clear: () => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast must be used inside <ToastProvider>.')
  return value
}
