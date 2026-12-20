import { LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'

/**
 * Shown in the page area while a page's code loads. It stays invisible for the first moment, so a fast load
 * never flashes a spinner.
 */
export function PageFallback() {
  const [isVisible, setIsVisible] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setIsVisible(true), 250)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div role="status" aria-live="polite" className="flex min-h-64 items-center justify-center">
      {isVisible && (
        <span className="inline-flex items-center gap-2 text-sm text-slate-500 motion-safe:animate-fade-in">
          <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
          در حال بارگذاری…
        </span>
      )}
    </div>
  )
}
