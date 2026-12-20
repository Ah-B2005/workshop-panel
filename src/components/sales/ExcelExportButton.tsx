import { FileSpreadsheet } from 'lucide-react'
import { useRef, useState } from 'react'
import { useToast } from '../../hooks/useToast'
import { buttonClass } from '../ui'

/**
 * A `خروجی اکسل` button. The workbook code loads only on the first click (dynamic import); a second click
 * while a file is being built does nothing. `onExport` resolves `false` when it downloaded nothing (a refusal
 * or an empty selection it already explained), so no success toast follows.
 */
export function ExcelExportButton({
  label,
  onExport,
  size = 'md',
  variant = 'secondary',
}: {
  label: string
  onExport: () => Promise<boolean | void>
  size?: 'sm' | 'md'
  variant?: 'primary' | 'secondary'
}) {
  const toast = useToast()
  const isBusy = useRef(false)
  const [isExporting, setIsExporting] = useState(false)

  const handleClick = async () => {
    if (isBusy.current) return
    isBusy.current = true
    setIsExporting(true)
    try {
      const result = await onExport()
      if (result !== false) toast.success('فایل اکسل آماده دانلود شد.')
    } catch {
      toast.error('ساخت فایل اکسل انجام نشد. دوباره تلاش کنید.')
    } finally {
      isBusy.current = false
      setIsExporting(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isExporting}
      aria-busy={isExporting}
      className={buttonClass(variant, size)}
    >
      <FileSpreadsheet aria-hidden className="size-4" />
      {label}
    </button>
  )
}
