/**
 * Copies text to the clipboard. Falls back to a hidden textarea when the Clipboard API is missing or refused,
 * which happens on plain-HTTP local network addresses. Resolves `false` only when both ways failed.
 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Permission refused or document not focused: try the fallback below.
    }
  }
  return copyWithTextarea(text)
}

function copyWithTextarea(text: string): boolean {
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.insetBlockStart = '0'
  textarea.style.insetInlineStart = '0'
  textarea.style.opacity = '0'
  textarea.style.pointerEvents = 'none'

  const previouslyFocused = document.activeElement
  document.body.appendChild(textarea)
  textarea.select()
  textarea.setSelectionRange(0, text.length)

  let isCopied = false
  try {
    // Deprecated, but still the only synchronous fallback that works without permissions.
    isCopied = document.execCommand('copy')
  } catch {
    isCopied = false
  }

  textarea.remove()
  if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus({ preventScroll: true })
  return isCopied
}
