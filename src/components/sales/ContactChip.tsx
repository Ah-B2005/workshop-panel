import { AtSign, ExternalLink, Mail, MessageSquareText, Phone } from 'lucide-react'
import { useToast } from '../../hooks/useToast'
import { copyText } from '../../utils/clipboard'
import { parseContact } from '../../utils/contactLink'
import { EXTERNAL_LINK_PROPS } from '../../utils/url'

const CHIP =
  'relative z-10 inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 text-xs text-slate-700 transition-colors'

/** A lead's contact as the right action: call, copy a handle, or open a link. Plain text otherwise. */
export function ContactChip({ value }: { value: string }) {
  const toast = useToast()
  const contact = parseContact(value)
  if (!contact) return null

  switch (contact.kind) {
    case 'phone':
      return (
        <a href={contact.href} aria-label={`تماس با ${contact.display}`} className={`${CHIP} hover:bg-slate-50`}>
          <Phone aria-hidden className="size-3.5 shrink-0 text-slate-400" />
          <bdi dir="ltr" className="truncate tabular-nums">
            {contact.display}
          </bdi>
        </a>
      )
    case 'email':
      return (
        <a href={contact.href} aria-label={`ایمیل به ${contact.display}`} className={`${CHIP} hover:bg-slate-50`}>
          <Mail aria-hidden className="size-3.5 shrink-0 text-slate-400" />
          <bdi dir="ltr" className="truncate">
            {contact.display}
          </bdi>
        </a>
      )
    case 'handle':
      return (
        <button
          type="button"
          aria-label={`کپی آیدی ${contact.handle}`}
          onClick={async () => {
            const isCopied = await copyText(contact.handle)
            if (isCopied) toast.success(`آیدی ${contact.handle} کپی شد.`)
            else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
          }}
          className={`${CHIP} hover:bg-slate-50`}
        >
          <AtSign aria-hidden className="size-3.5 shrink-0 text-slate-400" />
          <bdi dir="ltr" className="truncate">
            {contact.handle.slice(1)}
          </bdi>
        </button>
      )
    case 'url':
      return (
        <a
          href={contact.href}
          {...EXTERNAL_LINK_PROPS}
          aria-label={`باز کردن ${contact.display}`}
          className={`${CHIP} hover:bg-slate-50`}
        >
          <ExternalLink aria-hidden className="size-3.5 shrink-0 text-slate-400" />
          <bdi dir="ltr" className="truncate">
            {contact.display}
          </bdi>
        </a>
      )
    case 'text':
      return (
        <span className={CHIP}>
          <MessageSquareText aria-hidden className="size-3.5 shrink-0 text-slate-400" />
          <span className="truncate">{contact.display}</span>
        </span>
      )
  }
}
