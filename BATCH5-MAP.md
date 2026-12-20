# BATCH5-MAP.md — exact shapes, helpers and touchpoints for Batch 5

Read after `HANDOFF.md` and `CLAUDE.md`. This file only lists what Batch 5 will touch. `DB_VERSION = 6`: new fields
stay OPTIONAL, `schema.ts` checks their types only, and `utils/backup.ts` checks their values strictly.

## 1. Exact shapes (`src/types/index.ts`)
- `SalesContactOwnerId` = `'beik' | 'davari'` (never `'jahangiri'`; legacy fallback `'davari'`).
- `Lead = B2BLead | B2CLead`, both from `LeadBase extends BaseEntity` (`id`, `createdAt`, `updatedAt`, `createdBy`,
  `deletedAt`, `activityLog`).
  - `LeadBase`: `source: LeadSource`, `contactName`, `phone`, `request`, `assigneeId`, `stageEnteredAt`,
    `followUpDate: ISODate|null` (Stages 1 & 3: `تاریخ پیگیری بعدی`; Stage 2: `ددلاین پاسخ کارگاه`), `estimatedValue: Toman|null` (quote while open, order amount once `won`),
    `rejectionReason`, `rejectionCategory`, `referredAt`, `reorderReminderDate`, `reorderDismissed`,
    `printCategory: 'standard'|'metal'`, `commissionPercent`, `paymentStatus: 'pending'|'deposit'|'settled'`,
    `paidAmount`, `settlementMonth`, `clientSettled`, `deliveryDate`, `note`.
  - `LeadBase`, optional (Batch 3): `submittedBy`, `lostReason`, `lostNote`, `lostAt`, `lostFromStage`, `confirmedAt`.
  - `LeadBase`, optional (Batch 5A — **Implemented**): `contactOwnerId`, `workshopSummary`, `quoteNote`,
    `missingInfoNote`, `reQuoteCount`, `reQuoteReason`, `hasWorkshopHistory`, `referralCardSent`.
  - `B2BLead`: `track: 'b2b'`, `stage: B2BStage`, `companyName`, `industry`, `suggestedBy`.
  - `B2CLead`: `track: 'b2c'`, `stage: B2CStage`, `isUrgent`.
- Stage ids:
  - `PipelineStage` = `call_queue | catalog_sent | awaiting_3d_file | awaiting_workshop | pricing | won | lost`.
  - `SalesStage` (board columns) = `call_queue` (۱) → `awaiting_workshop` (۲) → `pricing` (۳) → `won` (۴).
  - `B2BStage` = `'wednesday_review' | PipelineStage` (`صندوق شرکت‌ها`); `B2CStage = PipelineStage`.
  - The legacy `catalog_sent` / `awaiting_3d_file` read as stage 1 through `normalizeSalesStage()` and are never
    rewritten.
- `LeadSource` = `instagram | telegram | bale | website | corporate_call`.
- `LostReason` = `high_price | no_current_need | no_response | beyond_capacity | duplicate_or_irrelevant | other`
  (`other` needs `lostNote`). `RejectionCategory` is legacy.
- `ExpenseEntry` (`ledger`, `entryType: 'expense'`): `title`, `amount`, `date`, `settlementId`, `note`,
  `category: graphic_design | advertising | transport | other` (`equipment` / `subscription` are legacy),
  `paidBy: UserId | 'team_fund'`. `RevenueEntry` is legacy and read by no view.
- `FixedRetainer`: `month`, `amount` (mirror only, never read for the fee), `isSettled`, `settledAt`, `note`.
- `WednesdayMeeting` (there is no "WednesdaySession" type): `date`, `isHeld`, `attendeeIds`, `notes`,
  `approvedCompanies: MeetingCompany[]`, `rejectedCompanies: RejectedMeetingCompany[]`, `createdTaskIds`.
- `AppSettings`: `monthlyReelsMin`, `monthlyReelsMax`; optional `retainerSchedule`, `channelGrowthBaseline`, `channelGrowthSnapshots`, `siteHealth`. `TaskArea` = `content | sales | website | general`.

## 2. Helpers to import (never reinvent)
- Drawer partial patch: `src/utils/leadDraft.ts`.
  - `draftFromLead`, `createLeadDraft`, `validateLeadDraft` (Persian digits; returns `{ errors, values }`).
  - `draftToLeadPatch(lead, draft, values, source, { canSettle, saved })`, `draftToNewLead`, `withMovedFields`.
  - In `LeadDrawer.tsx`: `savedDraft` / `setSavedDraft`; skip the write when the patch is empty.
- Permissions: `src/utils/permissions.ts`.
  - `hasFullSalesAccess`, `salesTabsFor`, `resolveSalesTab`, `canMutateLead`, `leadPatchRefusal`, `canTriageCompany`.
  - `leadAssigneeOptions`, `isSettledOrderLocked`, `isOwnExpense`, `expensePayerOptions`, `canChangeContractRate`,
    `canUseFullBackup`.
  - In components through `usePermissions()` (`src/hooks/usePermissions.ts`): `ensureLeadPatch`, `canSettle`, `ensure*`.
- Moves, gates and undo:
  - `src/components/sales/useLeadMove.tsx` → `useLeadMove`: one write per move and one undo that checks permission again.
  - `OrderGateModal.tsx` (into `won`) and `LostReasonModal.tsx` (into `lost`).
  - `src/utils/salesWorkflow.ts`:
    - stages: `normalizeSalesStage`, `salesStageOf`, `nextSalesStage`, `stageMovePatch`, `leadStageSnapshot`;
    - order: `orderFieldDefaults`, `createOrderGateDraft`, `validateOrderGate`, `orderGatePatch`;
    - archive: `lostPatch`, `restoreFromLostPatch`, `resolveLostInfo`, `lostInputError`;
    - intake: `buildCompanyProposal`, `buildReferralLead`, `REFERRAL_SOURCES`.
- Overlays: `src/components/Dialog.tsx` → `Modal`, `SlideOver`, `DialogHeader`; `src/hooks/useOverlay.ts` → `useOverlay` (Escape, backdrop, scroll lock; read its header before nesting overlays). `JalaliDatePicker` renders in a portal above them.
- Local Jalali dates: `src/utils/jalali.ts`.
  - `todayISO`, `toISODate`, `addDaysISO`, `diffDaysISO`, `isOverdue`, `formatJalali`, `formatRelativeDay`.
  - `jalaliMonthKeyOf`, `addMonthsToKey`, `startOfJalaliMonthISO`, `endOfJalaliMonthISO`, `nextWeekdayISO`,
    `WEDNESDAY_INDEX`. React: `useToday()` (`src/hooks/useToday.ts`).
- Live member at write time: `getSignedInUser()` (context) and `getPageMember()` (`src/services/session.ts`).
  Toasts: `useToast()`, with `{ label, onClick }` for undo.
- Ledger math: only `src/utils/financeSelectors.ts`.
  - `buildLedgerContext`, `monthlyLedgerOf`, `buildMonthlyLedger`, `buildArrears`, `buildRangeReport`.
  - `orderCommission`, `getOrderJalaliMonth`, `getExpenseJalaliMonth`, `resolveRetainerAmount`, `upsertRetainerStep`.

## 3. Touchpoints
Sales relay (every file that reads or writes a lead's stage, owner or quote):
- `src/types/index.ts`: new optional fields only (for example the workshop summary, print type or quote notes).
- `src/constants/labels.ts`: every new stage, button or field label (never inline).
- `src/utils/salesWorkflow.ts`: relay ownership and move patches (like `contentWorkflow.getStageOwnership`).
- `src/utils/leadDraft.ts`, `src/components/sales/LeadDrawer.tsx`: the decluttered form, kept partial-patch.
- `src/components/sales/useLeadMove.tsx`: hand-offs in the same write, plus the gates for `۱→۲`, `۲→۳`, `۳→۲`.
- `PipelineBoard.tsx`, `LeadCard.tsx`, `LeadTable.tsx`, `salesStageTheme.ts`, `SalesPills.tsx`,
  `SalesPipelineTab.tsx`: board, list, card buttons, `فوری`.
- `B2BInboxTab.tsx`, `CompanyProposalModal.tsx`, `src/components/wednesdays/useCompanyTriage.ts`: inbox → `مسئول تماس`.
- `LostArchive.tsx`, `LostReasonModal.tsx`, `LeadTrash.tsx`, `src/components/sales/useLostRestore.ts`:
  `ناموفق / بایگانی` kept apart from `حذف`.
- `ReferralsTab.tsx`, `CustomerReferralForm.tsx`, `src/hooks/useReferralCopy.ts`: the referral desk, never a figure.
- `src/components/QuickAddModal.tsx`: lead tabs.
- `src/utils/urgentFeed.ts`, `src/pages/DashboardPage.tsx`: lead rows, stage-aware buttons, the in-place
  `LeadDrawer`, `includeSales`.
- `src/components/calendar/calendarEvents.ts`: the sales category (follow-ups, reorders).
- `src/components/monitor/pmMetrics.ts`: workload and the 48h radar for leads.
- `src/utils/permissions.ts`, `src/hooks/usePermissions.ts`: any new right, decided only there.
- `src/utils/backup.ts` (strict value checks), `src/services/schema.ts` (type checks): every new field.
- `src/services/seed.ts` (CRLF, relative dates): demo leads in every new state.
- `tests-suite/check-sales.mts`, `tests-suite/check-batch3.mts`: regression checks.

Finance double-check:
- `src/utils/`: `financeSelectors.ts`, `ledgerWorkbooks.ts`, `reportWorkbooks.ts` (`صورتحساب مالی`), `xlsxExport.ts`, `salesTemplates.ts`.
- `src/pages/SalesFinancePage.tsx`; `src/components/sales/`: `FinanceLedgerTab`, `LedgerOrdersTable`, `ArrearsPanel`, `RetainerPanel`, `ContractRateModal`, `ExpensesSection`, `ExpenseTrash`, `ExpenseModal`, `MyExpensesTab`, `useExpenseActions`, `RangeReportPanel`, `ExcelExportButton`, `useSettlement`.

`چهارشنبه‌ها و دانش`:
- `src/pages/WednesdaysWikiPage.tsx`.
- `src/components/wednesdays/`: `WednesdayMeetingTab`, `MeetingPulseCards`, `useMeetingSession`, `ChannelGrowthCard`, `PhaseZeroTab`, `PhaseZeroItemModal`, `WikiTab`, `WikiArticleModal`.
- `src/utils/`: `meetingSession.ts`, `meetingPulse.ts` (`includeFinance`, `includeSite`), `meetingTemplates.ts`, `wikiText.ts`; `src/constants/contractSummary.ts`.
