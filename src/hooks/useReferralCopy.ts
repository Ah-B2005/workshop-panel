import { REFERRAL_COPIED_NOTE } from '../constants/labels'
import { useApp } from '../context/useApp'
import type { Lead } from '../types'
import { copyText } from '../utils/clipboard'
import { nowISO } from '../utils/jalali'
import { formatReferralCard, type ReferralCardLead } from '../utils/salesTemplates'
import { usePermissions } from './usePermissions'
import { useToast } from './useToast'

/**
 * `کپی کارت ارجاع` for a saved lead, wherever it is pressed: copies the card, then stamps `referredAt` and
 * logs the copy in the lead's activity history. `card` lets the drawer copy what is on screen before saving.
 * Resolves the stamp, or `null` when nothing was saved. The stamp changes the lead, so only its assignee or the
 * project manager may copy it from here (`utils/permissions.ts`).
 */
export function useReferralCopy(): (lead: Lead, card?: ReferralCardLead) => Promise<string | null> {
  const { update } = useApp()
  const { ensureCanMutate } = usePermissions()
  const toast = useToast()

  return async (lead, card = lead) => {
    if (!ensureCanMutate(lead.assigneeId)) return null
    const isCopied = await copyText(formatReferralCard(card))
    if (!isCopied) {
      toast.error('کپی انجام نشد. دوباره تلاش کنید.')
      return null
    }
    const referredAt = nowISO()
    try {
      await update('leads', lead.id, { referredAt }, REFERRAL_COPIED_NOTE)
      toast.success('کارت ارجاع کپی شد و زمان ارجاع ثبت شد؛ آماده ارسال برای کارفرما.')
      return referredAt
    } catch {
      toast.error('کارت کپی شد، اما زمان ارجاع ذخیره نشد. دوباره تلاش کنید.')
      return null
    }
  }
}
