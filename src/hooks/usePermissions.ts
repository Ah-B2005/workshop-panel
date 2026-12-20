import { useApp, useCurrentUser } from '../context/useApp'
import { SCRIPT_AND_REVIEW_OWNER } from '../constants/team'
import type { ContentItem, ExpenseEntry, Lead, SiteRequestSource, UserId } from '../types'
import {
  canDeleteContent,
  canManageContentSchedule,
  contentDeleteOwnerId,
  canChangeContractRate,
  canDeleteLead,
  canManageEmployerSettlement,
  canMutateAssignedItem,
  canMutateExpense,
  canMutateLead,
  canTriageCompany,
  COMPANY_DECISION_TEXT,
  contractRateText,
  employerSettlementText,
  hasFullSalesAccess,
  isSettledOrderLocked,
  leadOwnerId,
  leadPatchRefusal,
  leadRefusalText,
  readOnlyErrorText,
  canDeleteGrowthSnapshot,
  canLogChannelGrowth,
  canSetGrowthBaseline,
  channelGrowthLogText,
  growthBaselineText,
  growthDeleteText,
  canAccessSiteSupport,
  canCreateSiteTicket,
  canDeleteSiteTicket,
  canDeliverSiteTicket,
  canEditSiteExecutionNotes,
  canEditSiteHealth,
  canEditSiteTicketSpecs,
  canPurgeSiteTicket,
  canReopenSiteTicket,
  canReviewSiteTicket,
  canStartSiteTicket,
  siteClientRequestText,
  siteRequestSourceOptions,
  siteTicketRefusalText,
  type SiteTicketFacts,
} from '../utils/permissions'
import { useToast } from './useToast'

type ExpenseOwner = Pick<ExpenseEntry, 'paidBy' | 'createdBy'>

/**
 * The rules of `utils/permissions.ts` for the member on screen. `can*` while rendering; `ensure*` inside a
 * handler, an async save or an undo, right before it writes: it checks the member signed in at that moment,
 * says why when it refuses, and `false` means: write nothing. Always pass the STORED record, never a form's
 * values.
 */
export function usePermissions() {
  const { getSignedInUser } = useApp()
  const currentUser = useCurrentUser()
  const toast = useToast()

  const refuse = (text: string): false => {
    toast.error(text)
    return false
  }

  return {
    canMutate: (assigneeId: UserId | null | undefined) => canMutateAssignedItem(currentUser, assigneeId),
    ensureCanMutate: (assigneeId: UserId | null | undefined): boolean =>
      canMutateAssignedItem(getSignedInUser(), assigneeId) || refuse(readOnlyErrorText(assigneeId)),

    // Content relay (Batch 4): a stage-1 idea's delete is its creator's; the schedule is the project manager's.
    canDeleteContent: (item: ContentItem) => canDeleteContent(currentUser, item),
    ensureCanDeleteContent: (item: ContentItem): boolean =>
      canDeleteContent(getSignedInUser(), item) || refuse(readOnlyErrorText(contentDeleteOwnerId(item))),
    canManageSchedule: canManageContentSchedule(currentUser),
    ensureCanManageSchedule: (): boolean =>
      canManageContentSchedule(getSignedInUser()) || refuse(readOnlyErrorText(SCRIPT_AND_REVIEW_OWNER)),

    /** The project manager and the ledger keeper: figures in Toman, the pipeline and the ledger. */
    hasSalesAccess: hasFullSalesAccess(currentUser),
    /** The same, for the member signed in at this moment: work that finishes later (an Excel file) checks it. */
    hasSalesAccessNow: (): boolean => hasFullSalesAccess(getSignedInUser()),
    canSettle: canManageEmployerSettlement(currentUser),
    canChangeRate: canChangeContractRate(currentUser),
    canTriage: canTriageCompany(currentUser),

    canMutateLead: (lead: Lead) => canMutateLead(currentUser, lead),
    canDeleteLead: (lead: Lead) => canDeleteLead(currentUser, lead),
    isSettledLocked: (lead: Lead) => isSettledOrderLocked(currentUser, lead),
    ensureCanMutateLead: (lead: Lead): boolean =>
      canMutateLead(getSignedInUser(), lead) || refuse(readOnlyErrorText(leadOwnerId(lead))),
    /** Ownership, the settlement right and the settled-order lock, for one change of `lead`. */
    ensureLeadPatch: (lead: Lead, patch: Readonly<Record<string, unknown>>): boolean => {
      const refusal = leadPatchRefusal(getSignedInUser(), lead, patch)
      return refusal === null || refuse(leadRefusalText(refusal, lead))
    },
    ensureCanDeleteLead: (lead: Lead): boolean => {
      const user = getSignedInUser()
      if (!canMutateLead(user, lead)) return refuse(readOnlyErrorText(leadOwnerId(lead)))
      return canDeleteLead(user, lead) || refuse(leadRefusalText('settled', lead))
    },
    ensureCanTriage: (): boolean => canTriageCompany(getSignedInUser()) || refuse(COMPANY_DECISION_TEXT),
    ensureCanSettle: (): boolean => canManageEmployerSettlement(getSignedInUser()) || refuse(employerSettlementText()),
    ensureCanChangeRate: (): boolean => canChangeContractRate(getSignedInUser()) || refuse(contractRateText()),

    canMutateExpense: (expense: ExpenseOwner) => canMutateExpense(currentUser, expense),
    ensureCanMutateExpense: (expense: ExpenseOwner): boolean =>
      canMutateExpense(getSignedInUser(), expense) || refuse(readOnlyErrorText(expense.createdBy)),

    // Channel growth (Batch 4): readings, the baseline and deleting a reading.
    canLogGrowth: canLogChannelGrowth(currentUser),
    canSetGrowthBaseline: canSetGrowthBaseline(currentUser),
    canDeleteGrowthSnapshot: canDeleteGrowthSnapshot(currentUser),
    ensureCanLogGrowth: (): boolean => canLogChannelGrowth(getSignedInUser()) || refuse(channelGrowthLogText()),
    ensureCanSetGrowthBaseline: (): boolean =>
      canSetGrowthBaseline(getSignedInUser()) || refuse(growthBaselineText()),
    ensureCanDeleteGrowthSnapshot: (): boolean =>
      canDeleteGrowthSnapshot(getSignedInUser()) || refuse(growthDeleteText()),

    // Site support (Batch 4): pass the STORED ticket (normalized), never a form's values.
    canAccessSite: canAccessSiteSupport(currentUser),
    ensureCanAccessSite: (): boolean => canAccessSiteSupport(getSignedInUser()) || refuse(siteTicketRefusalText()),
    siteSourceOptions: siteRequestSourceOptions(currentUser),
    ensureCanCreateSiteTicket: (source: SiteRequestSource): boolean => {
      const user = getSignedInUser()
      if (!canAccessSiteSupport(user)) return refuse(siteTicketRefusalText())
      return canCreateSiteTicket(user, source) || refuse(siteClientRequestText())
    },
    canEditSiteSpecs: (ticket: SiteTicketFacts) => canEditSiteTicketSpecs(currentUser, ticket),
    ensureCanEditSiteSpecs: (ticket: SiteTicketFacts): boolean =>
      canEditSiteTicketSpecs(getSignedInUser(), ticket) || refuse(siteTicketRefusalText(ticket)),
    canDeleteSiteTicket: (ticket: SiteTicketFacts) => canDeleteSiteTicket(currentUser, ticket),
    ensureCanDeleteSiteTicket: (ticket: SiteTicketFacts): boolean =>
      canDeleteSiteTicket(getSignedInUser(), ticket) || refuse(siteTicketRefusalText(ticket)),
    canPurgeSiteTicket: canPurgeSiteTicket(currentUser),
    ensureCanPurgeSiteTicket: (ticket: SiteTicketFacts): boolean =>
      canPurgeSiteTicket(getSignedInUser()) || refuse(siteTicketRefusalText(ticket)),
    canEditSiteNotes: (ticket: SiteTicketFacts) => canEditSiteExecutionNotes(currentUser, ticket),
    ensureCanEditSiteNotes: (ticket: SiteTicketFacts): boolean =>
      canEditSiteExecutionNotes(getSignedInUser(), ticket) || refuse(siteTicketRefusalText(ticket)),
    canStartSiteTicket: (ticket: SiteTicketFacts) => canStartSiteTicket(currentUser, ticket),
    ensureCanStartSiteTicket: (ticket: SiteTicketFacts): boolean =>
      canStartSiteTicket(getSignedInUser(), ticket) || refuse(siteTicketRefusalText(ticket)),
    canDeliverSiteTicket: (ticket: SiteTicketFacts) => canDeliverSiteTicket(currentUser, ticket),
    ensureCanDeliverSiteTicket: (ticket: SiteTicketFacts): boolean =>
      canDeliverSiteTicket(getSignedInUser(), ticket) || refuse(siteTicketRefusalText(ticket)),
    canReviewSiteTicket: (ticket: SiteTicketFacts) => canReviewSiteTicket(currentUser, ticket),
    ensureCanReviewSiteTicket: (ticket: SiteTicketFacts): boolean =>
      canReviewSiteTicket(getSignedInUser(), ticket) || refuse(siteTicketRefusalText(ticket)),
    canReopenSiteTicket: (ticket: SiteTicketFacts) => canReopenSiteTicket(currentUser, ticket),
    ensureCanReopenSiteTicket: (ticket: SiteTicketFacts): boolean =>
      canReopenSiteTicket(getSignedInUser(), ticket) || refuse(siteTicketRefusalText(ticket)),
    canEditSiteHealth: canEditSiteHealth(currentUser),
    ensureCanEditSiteHealth: (): boolean => canEditSiteHealth(getSignedInUser()) || refuse(siteTicketRefusalText()),
  }
}
