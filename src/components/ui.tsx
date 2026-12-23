import { ChevronDown, type LucideIcon } from 'lucide-react'
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { toPersianDigits } from '../utils/format'

/** Shared building blocks and class names, so every screen uses the same visual language. */

export const PAGE_CONTAINER = 'w-full max-w-7xl px-4 sm:px-6 lg:px-8'

export const CARD = 'studio-card'

export const FIELD_FOCUS =
  'outline-none focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-accent-ring focus:border-accent'

const FIELD_BASE = `block rounded-lg border bg-input text-ink transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-ink-muted disabled:bg-input-disabled disabled:text-ink-muted ${FIELD_FOCUS}`
const FIELD_BORDER = 'border-input-border hover:border-input-border-hover'

/** 16px on phones so iOS does not zoom into the field. `SELECT_AUTO` omits `w-full` so explicit widths always win. */
export const SELECT_AUTO = `${FIELD_BASE} ${FIELD_BORDER} min-h-11 px-3 text-base sm:min-h-10 sm:text-sm`
export const INPUT = `w-full ${FIELD_BASE} ${FIELD_BORDER} min-h-11 px-3 text-base sm:min-h-10 sm:text-sm`

export const TEXTAREA = `w-full ${FIELD_BASE} ${FIELD_BORDER} resize-none px-3 py-2 text-base leading-7 sm:text-sm`

export const TEXTAREA_ATTENTION =
  'block w-full rounded-lg border border-tone-crimson-border bg-input px-3 py-2 text-base leading-7 text-ink transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-ink-muted outline-none hover:border-tone-crimson-dot focus:border-tone-crimson-dot focus:ring-2 focus:ring-tone-crimson-border focus:outline-none focus-visible:outline-none sm:text-sm'

type ButtonVariant = 'primary' | 'tonal' | 'secondary' | 'ghost' | 'danger' | 'onDark'
type ButtonSize = 'sm' | 'md'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-cta text-cta-ink shadow-cta hover:bg-cta-hover',
  tonal:
    'border border-accent-border bg-accent-soft text-accent-text hover:border-cta hover:bg-cta hover:text-cta-ink hover:shadow-cta',
  secondary:
    'border border-edge bg-surface text-ink-secondary shadow-card hover:border-edge-strong hover:bg-subtle hover:text-ink',
  ghost: 'text-ink-secondary hover:bg-hover hover:text-ink',
  danger:
    'border border-tone-crimson-border bg-surface text-tone-crimson-text hover:bg-tone-crimson-bg',
  onDark:
    'border border-edge-strong bg-elevated text-ink shadow-card hover:bg-hover',
}

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 text-xs sm:min-h-8',
  md: 'min-h-11 px-4 text-sm sm:min-h-10',
}

export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md'): string {
  return `inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]}`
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
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-ink-secondary">
        {label}
        {isRequired && <span className="ms-1 text-tone-crimson-text">*</span>}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-tone-crimson-text">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs leading-5 text-ink-muted">{hint}</p>
      )}
    </div>
  )
}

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
      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.97] disabled:cursor-not-allowed sm:min-h-9 ${
        isSelected
          ? 'border-accent-border bg-elevated font-semibold text-ink shadow-card'
          : 'border-edge bg-surface text-ink-secondary hover:border-edge-strong hover:bg-subtle hover:text-ink disabled:opacity-60 disabled:hover:bg-surface'
      }`}
    >
      {children}
    </button>
  )
}

// ---------------------------------------------------------------------------
// RTL-safe sliding SegmentedControl & TabList
// ---------------------------------------------------------------------------

export interface SegmentOption<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
  count?: number
}

/**
 * Recessed stone/graphite segmented track using equal-width CSS Grid columns in RTL so every option
 * stays 100% centered and flush with zero `translateX` offset bugs.
 */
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
      className={`${isFullWidth ? 'grid w-full auto-cols-fr grid-flow-col' : 'inline-grid auto-cols-max grid-flow-col'} items-stretch gap-0.5 rounded-lg border border-edge bg-recessed p-1`}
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
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border px-2.5 text-center text-xs transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed sm:min-h-8 sm:px-3 sm:text-[13px] ${
              isFullWidth ? 'py-1 leading-5' : 'whitespace-nowrap'
            } ${
              isSelected
                ? 'seg-thumb font-semibold text-ink'
                : 'border-transparent font-medium text-ink-muted hover:text-ink-secondary disabled:opacity-60'
            }`}
          >
            {Icon && (
              <Icon aria-hidden className={`size-3.5 shrink-0 ${isSelected ? 'text-accent-text' : ''}`} />
            )}
            <span>{option.label}</span>
            {option.count !== undefined && (
              <span
                className={`rounded-full border px-1.5 text-[11px] leading-4 tabular-nums ${
                  isSelected
                    ? 'border-accent-border bg-accent-soft text-accent-text'
                    : 'border-edge bg-surface/80 text-ink-muted'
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
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className="-mx-4 flex items-stretch gap-1 overflow-x-auto overflow-y-hidden px-4 shadow-[inset_0_-1px_0_var(--border-edge)] [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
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
            className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2.5 text-sm whitespace-nowrap transition-[color,border-color] duration-180 outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:ring-inset ${
              isSelected
                ? 'border-accent font-semibold text-ink'
                : 'border-transparent text-ink-muted hover:border-edge-strong hover:text-ink-secondary'
            }`}
          >
            {Icon && (
              <Icon aria-hidden className={`size-4 ${isSelected ? 'text-accent-text' : ''}`} />
            )}
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`rounded-full border px-1.5 text-[11px] leading-4 tabular-nums ${
                  isSelected
                    ? 'border-accent-border bg-accent-soft text-accent-text'
                    : 'border-edge bg-subtle text-ink-muted'
                }`}
              >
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
// Vertical Accordion (strictly vertical panels; session-only React state)
// ---------------------------------------------------------------------------

export interface AccordionSectionProps {
  title: ReactNode
  icon?: LucideIcon
  leading?: ReactNode
  summary?: ReactNode
  isOpen: boolean
  onToggle: () => void
  topBar?: ReactNode
  /** Optional bar always visible between header and collapsible body (e.g., live progress meter). */
  subHeader?: ReactNode
  headerMinHeightClass?: string
  headerClassName?: string
  bodyClassName?: string
  className?: string
  ariaLabel?: string
  children: ReactNode
}

/**
 * Reusable vertical collapsible panel with pure CSS `grid-template-rows` transition (~220ms,
 * reduced-motion safe), native `inert` focus blocking when collapsed, and safe RTL truncation.
 */
export function AccordionSection({
  title,
  icon: Icon,
  leading,
  summary,
  isOpen,
  onToggle,
  topBar,
  subHeader,
  headerMinHeightClass = 'min-h-11',
  headerClassName = '',
  bodyClassName = 'px-4 py-3',
  className = '',
  ariaLabel,
  children,
}: AccordionSectionProps) {
  const uid = useId()
  const triggerId = `${uid}-trigger`
  const panelId = `${uid}-panel`

  return (
    <section
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : triggerId}
      className={`overflow-hidden rounded-xl border border-edge bg-surface ${className}`}
    >
      {topBar}
      <button
        id={triggerId}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        data-open={isOpen ? 'true' : 'false'}
        onClick={onToggle}
        className={`flex w-full min-w-0 items-center gap-2 border-b px-3 py-2 text-start transition-[background-color,border-color,color,transform] duration-150 hover:bg-hover/60 active:scale-[0.996] ${headerMinHeightClass} ${
          isOpen ? 'border-edge-subtle bg-subtle/35' : 'border-transparent'
        } ${headerClassName}`}
      >
        {leading}
        {Icon && <Icon aria-hidden className="size-4 shrink-0 text-ink-muted" />}
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{title}</span>
        {summary && <span className="flex shrink-0 items-center gap-1.5">{summary}</span>}
        <ChevronDown
          aria-hidden
          className={`size-4 shrink-0 text-ink-muted transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>
      {subHeader}
      <div
        id={panelId}
        role="region"
        aria-labelledby={triggerId}
        data-open={isOpen ? 'true' : 'false'}
        inert={!isOpen}
        className="accordion-grid"
      >
        <div className="accordion-inner">
          <div className={bodyClassName}>{children}</div>
        </div>
      </div>
    </section>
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
    <div className="relative flex flex-col items-center overflow-hidden px-4 py-12 text-center">
      <div
        aria-hidden
        className="build-plate-grid pointer-events-none absolute inset-x-0 top-0 h-32 opacity-70 [mask-image:radial-gradient(ellipse_55%_75%_at_50%_40%,black,transparent)]"
      />
      <span className="studio-keycap relative flex size-12 items-center justify-center rounded-xl border border-edge-strong bg-surface text-ink-muted">
        <Icon aria-hidden className="size-5" />
      </span>
      <p className="relative mt-3.5 text-sm font-semibold text-ink">{title}</p>
      {description && <p className="relative mt-1 max-w-sm text-xs leading-6 text-ink-muted">{description}</p>}
      {action && <div className="relative mt-4">{action}</div>}
    </div>
  )
}
