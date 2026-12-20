/**
 * Short unique id. Deliberately avoids `crypto.randomUUID()`, which is missing when the app is opened
 * over plain HTTP on a local network address (e.g. testing from a phone).
 */
export function createId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  const random = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${Date.now().toString(36)}-${random}`
}
