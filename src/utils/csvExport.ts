/**
 * Local file downloads. The ledger's Excel export (`xlsxExport.ts`) replaced the Sprint 3 CSV ledger; the
 * formula guard is shared by both, so a cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return is
 * always shown as text.
 */

/** Leading spaces first: Excel ignores them, so ` =SUM(A1)` would still run as a formula. */
const FORMULA_START = /^\s*[=+\-@\t\r]/

export function neutralizeFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value
}

/** Saves the content as a file through a temporary link. Nothing leaves the device. */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Some browsers start the download only after the click handler returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Saves the text as a file through a temporary link. Nothing leaves the device. */
export function downloadTextFile(filename: string, text: string, type: string): void {
  downloadBlob(filename, new Blob([text], { type }))
}
