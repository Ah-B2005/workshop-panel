import { LoaderCircle } from 'lucide-react'

export function LoadingScreen() {
  return (
    <div
      role="status"
      className="flex min-h-dvh items-center justify-center gap-2 bg-canvas text-sm text-ink-muted"
    >
      <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
      در حال آماده‌سازی داده‌ها…
    </div>
  )
}
