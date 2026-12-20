import { useSyncExternalStore } from 'react'
import type { ISODate } from '../types'
import { todayISO } from '../utils/jalali'

const CHECK_INTERVAL_MS = 60_000

function subscribe(onChange: () => void): () => void {
  const timer = window.setInterval(onChange, CHECK_INTERVAL_MS)
  document.addEventListener('visibilitychange', onChange)
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onChange)
  }
}

/** Today's ISO date. Re-renders after midnight, so a tab left open overnight never shows yesterday. */
export function useToday(): ISODate {
  return useSyncExternalStore(subscribe, todayISO)
}
