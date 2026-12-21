import { Check, Plus, X } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import type { ChecklistItem } from '../types'
import { createId } from '../utils/id'
import { buttonClass, INPUT } from './ui'

interface ChecklistEditorProps {
  /** Used for the add field's label and the list's name. */
  label: string
  items: readonly ChecklistItem[]
  onChange: (items: ChecklistItem[], note: string) => void
  emptyText: string
}

/** Inline add, tick and remove. Every change is saved at once through `onChange`. */
export function ChecklistEditor({ label, items, onChange, emptyText }: ChecklistEditorProps) {
  const inputId = useId()
  const [title, setTitle] = useState('')

  const handleAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) return
    onChange([...items, { id: createId(), title: trimmed, isDone: false }], `«${trimmed}» اضافه شد`)
    setTitle('')
  }

  return (
    <div>
      {items.length > 0 ? (
        <ul aria-label={label} className="divide-y divide-edge-subtle">
          {items.map((item) => (
            <li key={item.id} className="group flex items-center gap-2 py-1.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={item.isDone}
                aria-label={item.title}
                onClick={() =>
                  onChange(
                    items.map((candidate) =>
                      candidate.id === item.id ? { ...candidate, isDone: !candidate.isDone } : candidate,
                    ),
                    `«${item.title}» ${item.isDone ? 'از حالت انجام‌شده برگشت' : 'انجام شد'}`,
                  )
                }
                className="flex size-10 shrink-0 items-center justify-center rounded-lg"
              >
                <span
                  className={`flex size-5 items-center justify-center rounded-md border transition-[background-color,border-color,color,transform] duration-150 ${
                    item.isDone
                      ? 'border-check-border bg-check-bg text-check-ink motion-safe:animate-check-pop'
                      : 'border-edge-strong bg-surface hover:border-accent'
                  }`}
                >
                  {item.isDone && <Check aria-hidden className="size-3.5" strokeWidth={2.75} />}
                </span>
              </button>
              <span
                className={`min-w-0 flex-1 text-sm break-words ${item.isDone ? 'text-ink-muted line-through' : 'text-ink'}`}
              >
                {item.title}
              </span>
              <button
                type="button"
                aria-label={`حذف «${item.title}»`}
                onClick={() =>
                  onChange(
                    items.filter((candidate) => candidate.id !== item.id),
                    `«${item.title}» حذف شد`,
                  )
                }
                className="flex size-10 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-tone-crimson-bg hover:text-tone-crimson-text"
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-ink-muted">{emptyText}</p>
      )}

      <form onSubmit={handleAdd} className="mt-2 flex gap-2">
        <label htmlFor={inputId} className="sr-only">
          {`افزودن به ${label}`}
        </label>
        <input
          id={inputId}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="مورد جدید"
          autoComplete="off"
          className={INPUT}
        />
        <button type="submit" disabled={!title.trim()} className={`${buttonClass('secondary')} shrink-0`}>
          <Plus aria-hidden className="size-4" />
          افزودن
        </button>
      </form>
    </div>
  )
}
