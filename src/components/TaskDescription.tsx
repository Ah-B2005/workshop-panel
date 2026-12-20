import { useId, useState } from 'react'
import { isLongDescription } from '../utils/tasks'

/**
 * A general task's description under its title (week view, day drawer, dashboard, Wednesday lists; never a
 * month cell). A long one is cut to two lines with `نمایش بیشتر`. The toggle never reaches the row it sits
 * in, so it can live inside a clickable row without opening or ticking anything.
 */
export function TaskDescription({ text }: { text: string }) {
  const id = useId()
  const [isOpen, setIsOpen] = useState(false)
  const isLong = isLongDescription(text)

  return (
    <div className="mt-0.5">
      <p
        id={id}
        className={`text-xs leading-5 break-words whitespace-pre-line text-slate-500 ${isLong && !isOpen ? 'line-clamp-2' : ''}`}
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
          className="inline-flex min-h-8 items-center rounded text-xs font-medium text-indigo-600 hover:text-indigo-800"
        >
          {isOpen ? 'بستن' : 'نمایش بیشتر'}
        </button>
      )}
    </div>
  )
}
