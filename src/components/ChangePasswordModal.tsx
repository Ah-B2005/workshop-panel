import { CheckCircle2, CircleAlert, Eye, EyeOff, LoaderCircle, Lock } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { useApp } from '../context/useApp'
import { DialogHeader, Modal } from './Dialog'
import { buttonClass, Field, INPUT } from './ui'

const MIN_PASSWORD_LENGTH = 8
const AUTO_CLOSE_MS = 1800

interface PasswordInputProps {
  id: string
  value: string
  onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  disabled: boolean
  isVisible: boolean
  onToggleVisible: () => void
  isInvalid: boolean
  placeholder: string
}

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  disabled,
  isVisible,
  onToggleVisible,
  isInvalid,
  placeholder,
}: PasswordInputProps) {
  return (
    <div className="relative">
      <Lock
        aria-hidden="true"
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
      />
      <input
        id={id}
        type={isVisible ? 'text' : 'password'}
        autoComplete={autoComplete}
        dir="ltr"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-invalid={isInvalid}
        placeholder={placeholder}
        className={`${INPUT} ps-10 pe-10 text-start`}
      />
      <button
        type="button"
        onClick={onToggleVisible}
        disabled={disabled}
        aria-label={isVisible ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
        className="absolute end-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-[background-color,color] duration-150 hover:bg-hover hover:text-ink disabled:opacity-50"
      >
        {isVisible ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
      </button>
    </div>
  )
}

/** Studio-glass modal allowing authenticated Supabase cloud users to change their password securely. */
export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const { changePassword } = useApp()
  const baseId = useId()
  const titleId = `${baseId}-title`
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSuccess, setIsSuccess] = useState(false)

  useEffect(() => {
    if (!isSuccess) return
    const timer = window.setTimeout(onClose, AUTO_CLOSE_MS)
    return () => window.clearTimeout(timer)
  }, [isSuccess, onClose])

  const handleRequestClose = () => {
    if (isSubmitting) return
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    onClose()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('همه فیلدها الزامی هستند.')
      return
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError('رمز عبور جدید باید حداقل ۸ کاراکتر باشد.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('تکرار رمز عبور جدید مطابقت ندارد.')
      return
    }
    if (newPassword === currentPassword) {
      setError('رمز عبور جدید باید با رمز فعلی متفاوت باشد.')
      return
    }

    setIsSubmitting(true)
    setError(null)
    try {
      const result = await changePassword(currentPassword, newPassword)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setIsSuccess(true)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={handleRequestClose} maxWidthClass="sm:max-w-md">
      <DialogHeader
        titleId={titleId}
        title="تغییر رمز عبور"
        subtitle="پس از تایید رمز فعلی، رمز جدید برای حساب ابری شما ذخیره می‌شود."
        onClose={handleRequestClose}
      />

      {isSuccess ? (
        <div className="p-5">
          <div
            role="status"
            className="flex items-start gap-3 rounded-lg border border-tone-emerald-border bg-tone-emerald-bg px-3.5 py-3 text-sm text-tone-emerald-text"
          >
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <p className="leading-6 font-medium">رمز عبور با موفقیت تغییر کرد.</p>
          </div>
          <div className="mt-5 flex justify-end">
            <button type="button" onClick={handleRequestClose} className={buttonClass('primary')}>
              بستن
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4 overflow-y-auto p-5">
          <Field label="رمز عبور فعلی" htmlFor={`${baseId}-current`} isRequired>
            <PasswordInput
              id={`${baseId}-current`}
              value={currentPassword}
              onChange={(value) => {
                setCurrentPassword(value)
                setError(null)
              }}
              autoComplete="current-password"
              disabled={isSubmitting}
              isVisible={showCurrent}
              onToggleVisible={() => setShowCurrent((prev) => !prev)}
              isInvalid={Boolean(error)}
              placeholder="رمز عبور فعلی"
            />
          </Field>

          <Field
            label="رمز عبور جدید"
            htmlFor={`${baseId}-new`}
            hint="حداقل ۸ کاراکتر"
            isRequired
          >
            <PasswordInput
              id={`${baseId}-new`}
              value={newPassword}
              onChange={(value) => {
                setNewPassword(value)
                setError(null)
              }}
              autoComplete="new-password"
              disabled={isSubmitting}
              isVisible={showNew}
              onToggleVisible={() => setShowNew((prev) => !prev)}
              isInvalid={Boolean(error)}
              placeholder="رمز عبور جدید"
            />
          </Field>

          <Field label="تکرار رمز عبور جدید" htmlFor={`${baseId}-confirm`} isRequired>
            <PasswordInput
              id={`${baseId}-confirm`}
              value={confirmPassword}
              onChange={(value) => {
                setConfirmPassword(value)
                setError(null)
              }}
              autoComplete="new-password"
              disabled={isSubmitting}
              isVisible={showConfirm}
              onToggleVisible={() => setShowConfirm((prev) => !prev)}
              isInvalid={Boolean(error)}
              placeholder="تکرار رمز عبور جدید"
            />
          </Field>

          {error && (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-tone-crimson-border bg-tone-crimson-bg px-3 py-2 text-xs font-medium text-tone-crimson-text"
            >
              <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-edge pt-4">
            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isSubmitting}
              className={buttonClass('secondary')}
            >
              انصراف
            </button>
            <button type="submit" disabled={isSubmitting} className={buttonClass('primary')}>
              {isSubmitting ? (
                <>
                  <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
                  <span>در حال ذخیره...</span>
                </>
              ) : (
                <span>ذخیره رمز جدید</span>
              )}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
