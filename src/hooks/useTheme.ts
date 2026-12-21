import { useCallback, useEffect, useState } from 'react'
import { applyTheme, readStoredTheme, saveStoredTheme, THEME_KEY, type UiTheme } from '../services/session'

/** React state synced with the `ui-theme` key and `.dark` class on `<html>`. */
export function useTheme() {
  const [theme, setThemeState] = useState<UiTheme>(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'dark'
    }
    return readStoredTheme()
  })

  const setTheme = useCallback((next: UiTheme) => {
    setThemeState(next)
    applyTheme(next)
    saveStoredTheme(next)
  }, [])

  const toggleTheme = useCallback(() => {
    setThemeState((current) => {
      const next: UiTheme = current === 'dark' ? 'light' : 'dark'
      applyTheme(next)
      saveStoredTheme(next)
      return next
    })
  }, [])

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_KEY && event.key !== null) return
      const next: UiTheme = event.newValue === 'dark' ? 'dark' : 'light'
      setThemeState(next)
      applyTheme(next)
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  return { theme, isDark: theme === 'dark', setTheme, toggleTheme }
}
