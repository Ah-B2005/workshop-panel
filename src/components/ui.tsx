import type { LucideIcon } from 'lucide-react'
import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { toPersianDigits } from '../utils/format'

/** Shared building blocks and class names, so every screen uses the same visual language. */

/**
 * The one width for every screen: the sticky header and `<main>` in `Layout.tsx` both use it, and pages add
 * no `max-w-*` of their own, so titles line up with the cards below.
 * Anchored to the start edge, next to the sidebar: centering it with `mx-auto` split the spare width of a
 * wide monitor and left a gap between the sidebar and the page title.
 */
export const PAGE_CONTAINER = 'w-full max-w-7xl px-4 sm:px-6 lg:px-8'

export const CARD =
  'rounded-xl border border-slate-200/90 bg-white shadow-xs transition-shadow hover:shadow-sm'

/**
 * One focus treatment for every field: the browser outline is switched off and replaced by a soft ring
 * plus a border tint, so focus never shows as a double border.
 */
export const FIELD_FOCUS =
  'outline-none focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500'

const FIELD_BASE = `block w-full rounded-lg border bg-white text-slate-900 transition-[border-color,box-shadow] placeholder:text-slate-400 disabled:bg-slate-50 ${FIELD_FOCUS}`
const FIELD_BORDER = 'border-slate-200 hover:border-slate-300'

/** 16px on phones so iOS does not zoom into the field. */
export const INPUT = `${FIELD_BASE} ${FIELD_BORDER} min-h-11 px-3 text-base sm:min-h-10 sm:text-sm`

export const TEXTAREA = `${FIELD_BASE} ${FIELD_BORDER} px-3 py-2 text-base leading-7 sm:text-sm`

/** A textarea that must be filled in right now, e.g. the revision note. Same focus ring, in rose. */
export const TEXTAREA_ATTENTION =
  'block w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-base leading-7 text-slate-900 transition-[border-color,box-shadow] placeholder:text-slate-400 outline-none hover:border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 focus:outline-none focus-visible:outline-none sm:text-sm'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'onDark'
type ButtonSize = 'sm' | 'md'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-indigo-600 text-white shadow-xs hover:bg-indigo-700',
  secondary:
    'border border-slate-200 bg-white text-slate-700 shadow-xs hover:bg-slate-50 hover:text-slate-900',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  danger: 'border border-rose-200 bg-white text-rose-700 hover:bg-rose-50',
  onDark: 'bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15',
}

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 text-xs sm:min-h-8',
  md: 'min-h-11 px-4 text-sm sm:min-h-10',
}

export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md'): string {
  return `inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]}`
}

// ---------------------------------------------------------------------------
// Form fields
// ---------------------------------------------------------------------------

interface FieldProps {
  label: ReactNode
  htmlFor?: string
  hint?: string
  error?: string | null
  isRequired?: boolean
  className?: string
  children: ReactNode
}

export function Field({ label, htmlFor, hint, error, isRequired, className = '', children }: FieldProps) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
        {isRequired && <span className="ms-1 text-rose-600">*</span>}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-rose-700">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs leading-5 text-slate-500">{hint}</p>
      )}
    </div>
  )
}

/** Toggle chip for multi- or single-choice lists, e.g. platforms or sources. */
export function ChipToggle({
  isSelected,
  onClick,
  disabled,
  children,
}: {
  isSelected: boolean
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={isSelected}
      onClick={onClick}
      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors disabled:cursor-not-allowed sm:min-h-9 ${
        isSelected
          ? 'border-indigo-600 bg-indigo-600 font-medium text-white shadow-xs'
          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 disabled:hover:bg-white'
      }`}
    >
      {children}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Segmented control and tabs
// ---------------------------------------------------------------------------

export interface SegmentOption<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
  count?: number
}

/** Pick one of a few options. Each option is a pressed/unpressed button. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  isFullWidth = false,
}: {
  label: string
  options: readonly SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  isFullWidth?: boolean
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`${isFullWidth ? 'flex w-full' : 'inline-flex'} rounded-lg bg-slate-200/60 p-0.5`}
    >
      {options.map((option) => {
        const isSelected = option.value === value
        const Icon = option.icon
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(option.value)}
            className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-sm transition-colors disabled:cursor-not-allowed sm:min-h-9 ${
              isFullWidth ? 'py-1.5 text-center leading-5' : 'whitespace-nowrap'
            } ${
              isSelected
                ? 'bg-indigo-600 font-semibold text-white shadow-xs'
                : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 disabled:opacity-60 disabled:hover:bg-transparent'
            }`}
          >
            {Icon && <Icon aria-hidden className="size-4" />}
            {option.label}
            {option.count !== undefined && (
              <span
                className={`rounded-full px-1.5 text-xs tabular-nums ${
                  isSelected ? 'bg-white/20 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'
                }`}
              >
                {toPersianDigits(option.count)}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function tabId(idPrefix: string, value: string): string {
  return `${idPrefix}-tab-${value}`
}

export function tabPanelId(idPrefix: string, value: string): string {
  return `${idPrefix}-panel-${value}`
}

/** Accessible tab strip. Arrow keys follow the RTL reading order. */
export function TabList<T extends string>({
  label,
  idPrefix,
  tabs,
  value,
  onChange,
}: {
  label: string
  idPrefix: string
  tabs: readonly SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)

  const handleKeyDown = (event: KeyboardEvent) => {
    const index = tabs.findIndex((tab) => tab.value === value)
    const moves: Record<string, number> = {
      ArrowLeft: index + 1,
      ArrowRight: index - 1,
      Home: 0,
      End: tabs.length - 1,
    }
    const target = moves[event.key]
    if (target === undefined) return
    event.preventDefault()
    const next = tabs[(target + tabs.length) % tabs.length]
    onChange(next.value)
    listRef.current?.querySelector<HTMLElement>(`#${CSS.escape(tabId(idPrefix, next.value))}`)?.focus()
  }

  return (
    // The baseline is an inset shadow, not a border, so the active underline can sit on top of it without
    // a negative margin. Vertical overflow is hidden and the scrollbar is invisible: no stray ▲ ● ▼ on Windows.
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className="-mx-4 flex items-stretch gap-1 overflow-x-auto overflow-y-hidden px-4 shadow-[inset_0_-1px_0_var(--color-slate-200)] [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab) => {
        const isSelected = tab.value === value
        const Icon = tab.icon
        return (
          <button
            key={tab.value}
            id={tabId(idPrefix, tab.value)}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-controls={tabPanelId(idPrefix, tab.value)}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onChange(tab.value)}
            className={`inline-flex min-h-12 shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm whitespace-nowrap transition-colors focus-visible:outline-offset-[-2px] ${
              isSelected
                ? 'border-indigo-600 font-semibold text-slate-900'
                : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
            }`}
          >
            {Icon && (
              <Icon aria-hidden className={`size-4 ${isSelected ? 'text-indigo-600' : ''}`} />
            )}
            {tab.label}
            {tab.count !== undefined && (
              <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600 tabular-nums">
                {toPersianDigits(tab.count)}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      <span className="flex size-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
        <Icon aria-hidden className="size-5" />
      </span>
      <p className="mt-3 text-sm font-semibold text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-xs leading-6 text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
