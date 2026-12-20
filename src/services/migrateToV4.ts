import { COMMISSION_RATES } from '../constants/contract'
import type { CustomerPaymentStatus, PrintCategory } from '../types'
import { clampPercent, syncPaidAmount, toToman } from '../utils/finance'
import { isJalaliMonthKey, jalaliMonthKeyOf } from '../utils/jalali'
import { isRejectionCategory } from '../utils/leadWorkflow'

/**
 * v3 -> v4 (Sprint 3, Sales & Finance). Non-destructive: every record is kept.
 * - Customer (B2C) leads join the shared pipeline: `new` -> `در صف تماس`, `in_conversation` -> `تماس و ارسال کاتالوگ`.
 * - Every lead gets the contract fields. Won orders are backfilled: non-metal 10%, settlement month from the
 *   month they were won, and a paid amount that matches their payment status. Details recorded on a
 *   Sprint 1 commission entry for the same lead (rate, amount, payment, settled cycle) are carried over.
 * - New `fixedRetainers` collection, empty unless the data already had one. A month with no saved record
 *   owes the contract default, computed by `finance.ts`.
 */

type UnknownRecord = Record<string, unknown>

const PAYMENT_STATUSES: readonly CustomerPaymentStatus[] = ['pending', 'deposit', 'settled']

function asRecords(value: unknown): UnknownRecord[] {
  return Array.isArray(value)
    ? value.filter((item): item is UnknownRecord => typeof item === 'object' && item !== null)
    : []
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isPaymentStatus(value: unknown): value is CustomerPaymentStatus {
  return PAYMENT_STATUSES.some((status) => status === value)
}

const LEGACY_B2C_STAGES: Record<string, string> = {
  new: 'call_queue',
  in_conversation: 'catalog_sent',
}

function upgradeLead(lead: UnknownRecord, legacy: UnknownRecord | undefined, settledCycles: Set<unknown>) {
  const next: UnknownRecord = { ...lead }
  if (next.track === 'b2c' && typeof next.stage === 'string' && next.stage in LEGACY_B2C_STAGES) {
    next.stage = LEGACY_B2C_STAGES[next.stage]
  }
  const isWon = next.stage === 'won'

  const printCategory: PrintCategory = next.printCategory === 'metal' ? 'metal' : 'standard'
  next.printCategory = printCategory
  next.commissionPercent = isNumber(next.commissionPercent)
    ? clampPercent(next.commissionPercent)
    : isNumber(legacy?.commissionPercent)
      ? clampPercent(legacy.commissionPercent)
      : COMMISSION_RATES[printCategory]

  if (!isNumber(next.estimatedValue)) {
    next.estimatedValue = isNumber(legacy?.orderValue) ? toToman(legacy.orderValue) : null
  }

  const legacyStatus = legacy?.paymentStage
  const paymentStatus: CustomerPaymentStatus = isPaymentStatus(next.paymentStatus)
    ? next.paymentStatus
    : isWon && isPaymentStatus(legacyStatus)
      ? legacyStatus
      : 'pending'
  next.paymentStatus = paymentStatus
  const orderAmount = isNumber(next.estimatedValue) ? next.estimatedValue : null
  next.paidAmount = syncPaidAmount(paymentStatus, orderAmount, isNumber(next.paidAmount) ? next.paidAmount : 0)

  if (!isJalaliMonthKey(next.settlementMonth)) {
    const wonAt = typeof legacy?.date === 'string' ? legacy.date : next.stageEnteredAt
    next.settlementMonth = isWon && typeof wonAt === 'string' ? jalaliMonthKeyOf(wonAt) : null
  }
  if (typeof next.clientSettled !== 'boolean') {
    next.clientSettled = isWon && legacy !== undefined && settledCycles.has(legacy.settlementId)
  }
  if (typeof next.reorderDismissed !== 'boolean') next.reorderDismissed = false
  if (typeof next.deliveryDate !== 'string') next.deliveryDate = null
  if (!isRejectionCategory(next.rejectionCategory)) next.rejectionCategory = null
  return next
}

export function migrateToV4(database: UnknownRecord): UnknownRecord {
  const ledger = asRecords(database.ledger)
  const settledCycles = new Set(
    asRecords(database.settlements)
      .filter((cycle) => cycle.status === 'settled')
      .map((cycle) => cycle.id),
  )
  const legacyCommission = new Map<unknown, UnknownRecord>()
  for (const entry of ledger) {
    if (entry.entryType === 'revenue' && entry.kind === 'commission' && !entry.deletedAt && entry.leadId) {
      legacyCommission.set(entry.leadId, entry)
    }
  }

  const leads = asRecords(database.leads).map((lead) =>
    upgradeLead(lead, legacyCommission.get(lead.id), settledCycles),
  )

  // Months without a saved retainer already owe the contract default (finance.ts), so nothing is invented
  // here: a restored old backup keeps exactly the retainers it had.
  const fixedRetainers = asRecords(database.fixedRetainers)

  return { ...database, leads, fixedRetainers }
}
