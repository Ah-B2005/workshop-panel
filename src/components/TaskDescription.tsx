import { useId, useState } from 'react'
import { isLongDescription } from '../utils/tasks'

export function TaskDescription({ text, isCompact = false }: { text: string; isCompact?: boolean }) {
  const id = useId()
  const [isOpen, setIsOpen] = useState(false)
  const isLong = isLongDescription(text) || (isCompact && text.trim().length > 68)

  return (
    <div className="mt-0.5">
      <p
        id={id}
        className={`text-xs leading-5 break-words whitespace-pre-line text-ink-muted ${
          isLong && !isOpen ? (isCompact ? 'line-clamp-1' : 'line-clamp-2') : ''
        }`}
      >
        {text}
      </p>
      {isLong && (
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={(event) => {
            event.stopPropagation()
            setIsOpen((current) => !current)
          }}
          className="inline-flex min-h-8 items-center rounded text-xs font-medium text-accent-text hover:underline"
        >
          {isOpen ? 'بستن' : 'نمایش بیشتر'}
        </button>
      )}
    </div>
  )
}
