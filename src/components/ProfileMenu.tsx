import { ChevronDown, KeyRound, LogOut } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { useApp, useCurrentUser } from '../context/useApp'
import { useOverlay } from '../hooks/useOverlay'
import { DataToolsMenu, type DataToolActions } from './DataTools'
import { UserAvatar } from './UserAvatar'
import { UserSwitcher } from './UserSwitcher'

/** Desktop sidebar menu. On phones the same actions live in the `بیشتر` drawer. */
export function ProfileMenu({
  dataTools,
  onOpenChangePassword,
}: {
  dataTools: DataToolActions
  onOpenChangePassword: () => void
}) {
  const currentUser = useCurrentUser()
  const containerRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((current) => !current)}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-start transition-[background-color,color] duration-150 hover:bg-hover"
      >
        <UserAvatar user={currentUser} isDecorative />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-sm font-semibold text-ink">{currentUser.name}</span>
          <span className="block truncate text-xs text-ink-muted">{currentUser.focus}</span>
        </span>
        <ChevronDown
          aria-hidden
          className={`size-4 shrink-0 text-ink-secondary transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>
      {isOpen && (
        <ProfilePanel
          containerRef={containerRef}
          dataTools={dataTools}
          onOpenChangePassword={() => {
            setIsOpen(false)
            onOpenChangePassword()
          }}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  )
}

function ProfilePanel({
  containerRef,
  dataTools,
  onOpenChangePassword,
  onClose,
}: {
  containerRef: RefObject<HTMLDivElement | null>
  dataTools: DataToolActions
  onOpenChangePassword: () => void
  onClose: () => void
}) {
  const { signOut, isCloudAuth } = useApp()
  const panelRef = useRef<HTMLDivElement>(null)
  useOverlay(panelRef, { onClose })

  const closeFromOutside = useEffectEvent((event: PointerEvent) => {
    if (event.target instanceof Node && !containerRef.current?.contains(event.target)) onClose()
  })
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => closeFromOutside(event)
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [])

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="حساب کاربری"
      className="absolute inset-x-0 bottom-full z-30 mb-2 rounded-xl border border-edge-strong bg-elevated p-2 text-ink shadow-elevated motion-safe:animate-pop-in"
    >
      {!isCloudAuth && <UserSwitcher onSwitch={onClose} />}
      {(dataTools.canUseFullBackup || dataTools.canResetDemoData) && (
        <>
          {!isCloudAuth && <div className="my-2 border-t border-edge" />}
          <DataToolsMenu actions={dataTools} onPicked={onClose} size="popover" />
        </>
      )}
      {(!isCloudAuth || dataTools.canUseFullBackup || dataTools.canResetDemoData) && (
        <div className="my-2 border-t border-edge" />
      )}
      {isCloudAuth && (
        <button
          type="button"
          onClick={onOpenChangePassword}
          className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-sm text-ink-secondary transition-[background-color,color] duration-150 hover:bg-hover hover:text-ink"
        >
          <KeyRound aria-hidden className="size-4 text-ink-muted" />
          تغییر رمز عبور
        </button>
      )}
      <button
        type="button"
        onClick={signOut}
        className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-sm text-ink-secondary transition-[background-color,color] duration-150 hover:bg-tone-crimson-bg hover:text-tone-crimson-text"
      >
        <LogOut aria-hidden className="size-4 -scale-x-100 text-ink-muted" />
        خروج
      </button>
    </div>
  )
}
