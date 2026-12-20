/** Table sorting shared by the lead and content lists. */

export type SortDirection = 'asc' | 'desc'

/** A row's value for the sorted column, or null when it has none (no date, a closed lead, no amount). */
export type SortValue = string | number | null

/**
 * Compares two sort values. Rows without a value stay at the bottom in BOTH directions: flipping the order
 * reverses the real values only, so an empty date never jumps to the top of a descending list.
 * Returns 0 for two empty rows, so the caller's tie-breaker decides.
 */
export function compareSortValues(a: SortValue, b: SortValue, direction: SortDirection): number {
  if (a === null || b === null) return (a === null ? 1 : 0) - (b === null ? 1 : 0)
  const result =
    typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'fa')
  return direction === 'asc' ? result : -result
}
