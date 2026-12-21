import { Moon, Sun } from 'lucide-react'
import { useTheme } from '../hooks/useTheme'

/**
 * Unambiguous Light ↔ Dark Sun/Moon segmented toggle with 320ms rotating icon morph.
 * - `rail`: compact segmented Sun/Moon pair in the desktop sidebar utility footer.
 * - `drawer`: 48px mobile segmented pair inside the `بیشتر` drawer.
 * - `icon`: crisp >=44px icon button for the 375px mobile header or login console.
 */
export function ThemeToggle({ variant = 'rail' }: { variant?: 'rail' | 'drawer' | 'icon' }) {
  const { isDark, toggleTheme } = useTheme()
  const label = isDark ? 'حالت روشن' : 'حالت تیره'
  const Icon = isDark ? Sun : Moon

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={label}
        title={label}
        className="studio-keycap flex size-11 shrink-0 items-center justify-center rounded-lg border border-edge bg-surface text-ink-secondary transition-[background-color,border-color,color,transform] duration-150 hover:border-edge-strong hover:bg-hover hover:text-ink active:scale-[0.95]"
      >
        <Icon key={isDark ? 'sun' : 'moon'} aria-hidden className="theme-icon-swap size-4.5" />
      </button>
    )
  }

  const isDrawer = variant === 'drawer'
  return (
    <div
      role="group"
      aria-label="تغییر پوسته روشن و تیره"
      className={`grid w-full grid-cols-2 gap-1 rounded-lg border border-edge bg-recessed p-1 ${
        isDrawer ? 'min-h-12' : 'min-h-10'
      }`}
    >
      <button
        type="button"
        aria-pressed={!isDark}
        onClick={() => {
          if (isDark) toggleTheme()
        }}
        className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 text-xs transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.98] ${
          !isDark
            ? 'seg-thumb font-semibold text-ink'
            : 'font-medium text-ink-muted hover:text-ink-secondary'
        }`}
      >
        <Sun aria-hidden className={`size-3.5 ${!isDark ? 'text-tone-amber-dot' : ''}`} />
        روشن
      </button>
      <button
        type="button"
        aria-pressed={isDark}
        onClick={() => {
          if (!isDark) toggleTheme()
        }}
        className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 text-xs transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.98] ${
          isDark
            ? 'seg-thumb font-semibold text-ink'
            : 'font-medium text-ink-muted hover:text-ink-secondary'
        }`}
      >
        <Moon aria-hidden className={`size-3.5 ${isDark ? 'text-accent-text' : ''}`} />
        تیره
      </button>
    </div>
  )
}
