# CLAUDE.md — Persistent Rules (Sprint 1 and every future sprint)

Local-first internal Project Management & Operations web app for a 3-person agency that runs content
production, B2B/B2C sales and website delivery for a 3D printing workshop.
The product blueprint is in `SPEC.md`. Read it before starting any sprint, and build ONLY the sprint that was asked for.

## Setup & Execution

- Runs 100% locally. Do NOT initialize Git/GitHub, Supabase or any external backend unless explicitly asked.
- Stack: Vite + React + TypeScript, Tailwind CSS v4 (`@tailwindcss/vite` + `@import "tailwindcss";` in `src/index.css`),
  `@fontsource/vazirmatn`, `lucide-react`, `jalaali-js`. NEVER add a `tailwind.config.js` or any Tailwind v3 syntax.
- NEVER start a blocking `npm run dev` in the shell. Verify with `npx tsc --noEmit` and `npm run build` until both
  finish with zero errors.
- `tsconfig.json` includes `src` directly on purpose. Do NOT go back to the Vite template's `files: []` + references
  layout: with it, `npx tsc --noEmit` checks nothing and always passes.

## Non-Negotiable Engineering & UI Rules

### Language & Pixel-Perfect RTL
- 100% Persian UI (`<html lang="fa" dir="rtl">`), bundled `Vazirmatn` font globally. NEVER use the Google Fonts CDN.
- NEVER use physical horizontal Tailwind classes: `ml-*`, `mr-*`, `pl-*`, `pr-*`, `left-*`, `right-*`, `text-left`, `text-right`.
- ALWAYS use CSS Logical Properties: `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `text-end`
  (also `border-s`/`border-e`, `rounded-s`/`rounded-e`).
- Flip directional icons for RTL: "next/forward" is `ChevronLeft`, "previous/back" is `ChevronRight`.
- NEVER leave raw English UI labels, including `aria-label`, `title`, `placeholder` and error messages.
  The ONE exception is the metric names of `آنالیز ماهانه` (Total Views, Reach, Engagement, Net Growth, Followers,
  Members, DMs & Orders, Top Content, Key Insight), which the team reads in the platforms' own English. They live only
  in `ANALYTICS_METRIC_LABELS` (`src/constants/analyticsLabels.ts`) and render inside `<bdi dir="ltr">` so they never
  reorder the Persian around them. The copied client report stays fully Persian.
- NEVER put `tracking-*` (letter-spacing) on Persian text. It breaks the joined letters.

### Dates & Jalali Picker Architecture
- Store ALL dates/timestamps in ISO 8601 (`YYYY-MM-DD` or a full ISO string) in data models.
- Convert to Jalali (Shamsi) ONLY in the UI, via `src/utils/jalali.ts`.
- NEVER use native `<input type="date">` (it renders Gregorian). ALWAYS use the reusable `<JalaliDatePicker />`
  (`src/components/JalaliDatePicker.tsx`), built on `jalaali-js`.
- Calendar days are LOCAL days. Use `todayISO()` / `toISODate()`. NEVER use `toISOString().slice(0, 10)`: it is UTC,
  so it returns yesterday in Tehran between 00:00 and 03:30.
- The week starts on Saturday (`شنبه`, index 0) and ends on Friday (`جمعه`, index 6).

### Currency & Persian Digit Input
- All money is in Iranian Toman (`تومان`), stored as a plain `number`.
- Display via `formatToman()` / `toPersianDigits()` in `src/utils/format.ts` (e.g. `۱٬۵۰۰٬۰۰۰ تومان`). Where the unit
  is styled apart from a large number (stat tiles), use `formatNumber()` plus `TOMAN_UNIT`.
- Every ledger figure (screen, copied text, arrears, range report, `.xlsx`) comes from `financeSelectors.ts`. Never
  compute a total in a component, and never read `FixedRetainer.amount` for the fee: the contract schedule
  (`settings.retainerSchedule`, changed only through `تغییر نرخ قرارداد`, never retroactively) decides it.
- ALWAYS normalize user numeric input with `toEnglishDigits()` before parsing (or use `parseNumericInput()`, which does
  it for you) so Persian/Arabic keyboard digits never produce `NaN`.

### Visual Design System
- Clean, crisp, high-density SaaS aesthetic inspired by Linear/Notion. NO generic purple AI gradients, noisy SVG
  patterns or decorative clutter.
- Light mode default: `#F8FAFC` body (`bg-canvas`), `#FFFFFF` cards, subtle `border-slate-200` borders.
- Clear semantic status pills (emerald/amber/rose/sky/indigo) via `<StatusPill />`.
- Generous touch targets on mobile (at least 44px, `min-h-11`).
- Accent color is indigo (`indigo-600` primary buttons, `indigo-500` focus ring). Amber is the only warm accent.
- Layered surfaces (Sprint 2):
  - Desktop sidebar: `bg-slate-900 text-slate-100 border-e border-slate-800`. Brand badge is an indigo
    (`bg-indigo-600`) icon tile with a small amber accent. Items hover `hover:bg-slate-800/80`; the active item is
    `bg-indigo-500/15 text-white ring-1 ring-indigo-400/25` with a `w-1 rounded-full bg-indigo-400` indicator on the
    start edge.
  - The login screen and the mobile `بیشتر` drawer use the same dark slate + indigo surfaces.
  - Main canvas: `bg-slate-100/90`. Cards: the `CARD` class in `src/components/ui.tsx`
    (`bg-white border border-slate-200/90 rounded-xl shadow-xs hover:shadow-sm transition-shadow`).
  - The footer label `نسخه ۱.۰` stays `text-xs select-none`, `text-slate-600` on the dark sidebar.
- Alignment: the sticky header and the page body both use `PAGE_CONTAINER`
  (`w-full max-w-7xl px-4 sm:px-6 lg:px-8`), so the page title lines up with the start edge of the cards. It has no
  `mx-auto` on purpose: centered, it split a wide monitor's spare width and opened a gap beside the sidebar.
  Header: title + 1-line subtitle at the start; Jalali date pill + primary `+ ثبت سریع` at the end.
- KPI cards use `<KpiCard />`: a soft-tinted icon tile (indigo/emerald/amber/sky), a bold Persian figure, subtle
  helper text, and where relevant a thin `<MeterBar />` or one or two pills. Never more than two pills per card.
- Build forms and controls from `src/components/ui.tsx` (`Field`, `INPUT`, `TEXTAREA`, `buttonClass`,
  `SegmentedControl`, `TabList`, `ChipToggle`, `EmptyState`) and `<MemberPicker />` instead of restyling by hand.
- Feedback goes through toasts (`useToast()`), shown at the bottom end, never `alert()`.
- Modals and drawers: close on `Escape` and backdrop click, lock page scroll (`useOverlay`), and keep
  `<JalaliDatePicker />` (which renders in a portal) above them so it is never clipped.
- Never use `-mb-px` inside `overflow-x-auto` tab strips; always hide vertical overflow cleanly
  (`overflow-y-hidden`, hidden scrollbar), as `TabList` does.
- Always apply `outline-none focus:outline-none` alongside Tailwind `focus:ring-*` on form controls (`FIELD_FOCUS`
  in `ui.tsx`), so focus never shows as a double border.
- Segmented/chip selectors must clearly contrast active (`bg-indigo-600 text-white`) vs muted inactive states.
- Header inner wrapper and `<main>` inner wrapper in `Layout.tsx` must share the exact same `max-w-7xl` width and
  padding; individual pages must not apply narrower conflicting `max-w-*` wrappers.

### Mobile Navigation
- Desktop uses a fixed sidebar.
- Mobile uses a compact 5-slot bottom bar (`امروز`, `محتوا`, `فروش`, `تقویم`, `بیشتر`; the sales slot reads `معرفی`
  on the referral desk, via `navItemFor()`). `بیشتر` opens a clean
  drawer/sheet for `پشتیبانی سایت` (only for the members who see it, `isNavItemVisible()`), `چهارشنبه‌ها و دانش`,
  the user switcher and logout.
- NEVER cram 6 long Persian labels into a mobile tab bar.

### Data Layer & Reactivity
- Abstract all persistence behind the async repository in `src/services/db.ts`, backed by `localStorage`.
  Components NEVER touch `localStorage` directly.
- Pair it with the reactive `AppContext` (`src/context/AppContext.tsx`) so mutations immediately re-render all views
  without page reloads.
- `DB_VERSION` safely migrates or resets stale `localStorage` schemas. Bump it on EVERY change to a stored entity's shape
  or to the seed data, and add a step to `MIGRATIONS` when existing data must survive. Batches 2, 3 and 4 kept `6`
  because they were asked to: their new fields are all OPTIONAL, `schema.ts` checks only their types (stored data is
  never thrown away) and `utils/backup.ts` checks their values strictly before a restore (Batch 4:
  `hasValidContentBatch4Fields`, `hasValidGrowthSettings`, `hasValidSiteSupportData`). A legacy v6 backup without
  them, still holding the old site pages, deliverables and cost fields, restores as it is.

### Dynamic Seed Data
- All mock/seed dates MUST be generated dynamically relative to `new Date()` (today, -3 days, +2 days, +7 days, ...) so
  "this week", "today's story" and ">48h stuck alerts" always look alive immediately. NEVER hard-code a date.

### Safety & Privacy
- Support Soft Delete (`deletedAt?: string | null`) and a lightweight `ActivityLog` (`actorId`, `action`, `timestamp`) on
  content and financial entities. Views must filter out soft-deleted records with `isActive()`.
- Wrap the app in the Persian `ErrorBoundary` with a safe `ریست داده‌های آزمایشی` recovery button.
- NEVER store passwords or sensitive workshop credentials anywhere in the app.

### Symmetry & Discretion
- Every screen has the same layout, navigation, tabs and features for all 3 users. NEVER add a screen, nav item, tab
  or button that only one role gets, and NEVER render role names (`pm`, `member`, badges, labels).
  There are exactly three exceptions. Exception 1 is `فروش و مالی` (Batch 3, it overrides this rule on purpose), whose
  views are decided ONLY in `src/utils/permissions.ts`:
  - Full sales access (`hasFullSalesAccess`: بیک‌محمدلو and داوری): `صندوق شرکت‌ها (B2B)`, `میز فروش` (with
    `بایگانی ناموفق`), `دفتر کل مالی و تسویه` (monthly statement, arrears, range report, `.xlsx`).
  - Everyone else (جهانگیری) gets the referral desk, labelled `معرفی مشتری و هزینه‌ها` (mobile `معرفی`): exactly
    `صندوق شرکت‌ها (B2B)`, `معرفی مشتری (پیج و پیام‌رسان)` and `هزینه‌های من`. No Toman figure of an order, a
    commission, the retainer or another member's expense may reach him anywhere: the dashboard and the calendar
    drop sales follow-ups (`includeSales`), the meeting pulse and minutes drop finance (`includeFinance`), the lead
    drawer never opens, and the full JSON backup, restore and clean start are hidden and refused.
  - Employer money is the project manager's alone: `تغییر نرخ قرارداد`, the retainer's and each order's
    `تسویه کارفرما`, `ثبت تسویه` in the arrears, and changing, moving, deleting or restoring a settled order in any
    stage (`isSettledOrderLocked`). A lead past the inbox is assigned only to full sales access (`leadAssigneeOptions`).
  - The sub-tab is derived while rendering (`resolveSalesTab`), so a switch of member never flashes a tab they may
    not open. Every write and every undo checks again with the member signed in at that moment (`ensure*`).
  - Refusals never say "no access" (`دسترسی ندارید`); they name the record's owner or `بیک‌محمدلو` for settlement.
- Exception 2 is ownership (`src/utils/permissions.ts`): the project manager may change every assigned record,
  a member only the records assigned to them, always checked against the STORED assignee. On someone else's record
  the controls lock the same way everywhere: checkbox disabled, edit/delete/quick actions hidden, drawers and forms
  read-only with the `فقط مشاهده` banner. The ownership texts name only the record's owner, never a role: banner
  `فقط مشاهده — مسئول این مورد «[نام]» است.`, locked checkbox tooltip `مسئول این کار «[نام]» است`, refusal toast
  `مسئول این مورد «[نام]» است` (all from `permissions.ts`). `مدیر پروژه` appears NOWHERE in the UI or the seed.
  A read-only general-task form leaves `حجم کار` out of the DOM. Creating stays open to everyone, and shared records
  (shooting day, analytics, wiki, the Wednesday session record) stay editable by all.
  Since Batch 3 expenses belong to whoever recorded them (`isOwnExpense`), retainers and settlement to the project
  manager, and a company waiting in `صندوق شرکت‌ها` to whoever proposed it (approving or rejecting it is a sales
  decision for full sales access).
- Content relay (Batch 4, `contentWorkflow.ts`, `getStageOwnership`): every forward AND backward move hands the card
  to the next stage's owner in the same write, with one atomic undo (`useStageMove`). A stage-1 idea is deleted only
  by its creator or بیک‌محمدلو; the production gate (`مسئول روز آفیش`, `تدوینگر` = داوری/جهانگیری, `shootDate <=
  editDeadline <= publishDate` or `محتوای ذخیره`) is mandatory on the board, the drawer and its stage dropdown; a
  parked reserve (`ذخیره‌ها`) has no date, is out of the quota, the feed and the calendar, and only بیک‌محمدلو
  releases it (`ارسال به صف انتشار`). Growth: `تنظیم مبنا` and deleting a reading are بیک‌محمدلو's, logging is
  بیک‌محمدلو's and جهانگیری's, داوری reads.
- Exception 3 is `پشتیبانی سایت` (Batch 4), decided ONLY in the site section of `src/utils/permissions.ts`:
  - `canAccessSiteSupport`: بیک‌محمدلو and جهانگیری. For داوری the module does not exist: no nav item, a
    render-time route clamp (a stored route included) to `داشبورد امروز`, no ticket or `سایت` task in the dashboard
    (`includeSite`), the calendar (events, trash and the `سایت` pill), the meeting pulse and minutes, `+ ثبت سریع` or
    the task form's `سایت` chip; `openWebsiteTab` is a no-op, every site write is refused, and his restore or
    clean start keeps the current site data (`keepSiteData`). A `سایت` task goes only to `SITE_EXECUTOR_IDS`.
  - بیک‌محمدلو: everything (`درخواست کارفرما`, specs, stage 3 `ارسال‌شده به کارفرما` / `تایید کارفرما ← انجام شد`
    / `نیاز به بازنگری`, reopening, trash and `حذف دائمی`).
  - جهانگیری: records `پیشنهاد تیم` only; edits and trashes only his own stage-1 proposals (his trash shows only
    those); read-only specs otherwise; `یادداشت اجرا` in stages 1–2; `شروع انجام` and the delivery; read-only in
    stage 3, 4 and `آرشیو سایت`; the health bar.
  - Zero Toman anywhere in پشتیبانی سایت. Legacy `isOutOfContract` / `extraCost` are kept in storage, never read.
  - Legacy reading only (`normalizeSiteTicket`, never rewritten by reading): a revision assigned to داوری reads as
    جهانگیری's (stages 1, 2, 4) or بیک‌محمدلو's (stage 3); every write keeps the executor among the two.
- Defaults may follow the member: the dashboard opens on `کارهای من`, the calendar on the member's own work (`همه تیم`
  for the project manager). Every filter stays available to everyone.
- The Stealth PM Monitor (see `SPEC.md`) must have ZERO visible hints anywhere: no nav item, tooltip, cursor change,
  `aria-label`, console log or UI string. The footer label `نسخه ۱.۰` must look like plain, non-interactive text.

### Strict Persian UI Glossary (NEVER deviate or machine-translate)

| Concept | Persian label | Mobile tab |
| --- | --- | --- |
| Dashboard | `داشبورد امروز` | `امروز` |
| Calendar | `تقویم ددلاین‌ها` | `تقویم` |
| Content Hub | `مرکز محتوا` | `محتوا` |
| Sales & Finance | `فروش و مالی` | `فروش` |
| Site Support (was Website Project) | `پشتیبانی سایت` (`درخواست‌های کارفرما، اصلاحات و نگهداری سایت`) | in `بیشتر` |
| Site stages | `۱. ثبت درخواست`, `۲. در حال انجام`, `۳. بررسی و تایید کارفرما`, `۴. انجام‌شده`; `آرشیو سایت` | |
| Site sources | `درخواست کارفرما`, `پیشنهاد تیم`; `فوری`, `بازنگری N`, `تغییر سراسری یا فنی` | |
| Reserve bank | `ذخیره‌ها` (`محتوای ذخیره`, released by `ارسال به صف انتشار`) | |
| Ready to publish / upload day | `آماده انتشار`, `تاریخ نهایی بارگذاری`, `تحویل دستی` | |
| Batch 4 exports | `دانلود جدول انتشار` (everyone), `خروجی پکیج جامع ماهانه کارفرما` (full sales access) | |
| Meetings & Wiki | `چهارشنبه‌ها و دانش` (2 tabs: `جلسه چهارشنبه صبح`, `پایگاه دانش`) | in `بیشتر` |
| Lead | `سرنخ / مشتری` (NEVER "سرب") | |
| Kanban | `بورد تولید` | |
| Reels | `ریلز` | |
| Shooting Day | `روز آفیش کارگاه` | |
| QA / Review | `تایید بیک‌محمدلو` | |
| Out of contract | `خارج از قرارداد` | |
| Trash | `سطل زباله` | |
| Unsuccessful archive | `بایگانی ناموفق` (never the trash) | |
| Sales stages | `۱. تماس و پیگیری`, `۲. در انتظار کارگاه`, `۳. اعلام قیمت و نهایی‌سازی`, `۴. سفارش قطعی` | |
| Contract rate change | `تغییر نرخ قرارداد` | |
| Excel export | `خروجی اکسل`, `خروجی اکسل گزارش بازه‌ای` (`.xlsx`, never CSV) | |

Stage, source and status labels live in `src/constants/labels.ts`. Reuse them; never retype a label inside a component.

## Code Map

| Path | Purpose |
| --- | --- |
| `src/types/index.ts` | All entity models and the `Database` shape |
| `src/constants/` | Glossary labels, team members, navigation items |
| `src/utils/jalali.ts`, `src/utils/format.ts` | Dates, digits, money |
| `src/services/db.ts` | Versioned async repository, `resetDatabase()` |
| `src/services/seed.ts` | Relative-date Persian demo data |
| `src/services/session.ts` | Which member is signed in (id only, never a passcode) |
| `src/context/AppContext.tsx` | `AppProvider`: auth, live data, mutations, active route |
| `src/context/useApp.ts` | `useApp()` hook, the only way views read or change data |
| `src/components/` | Shared UI: `Layout`, `JalaliDatePicker`, `ErrorBoundary`, `ui.tsx`, `ContentDrawer`, `ShootingDayTab`, ... |
| `src/components/content/` | Production board pieces: `ProductionTab` (board / list / `آرشیو`), `BoardColumns`, `ContentCard`, `ContentTable`, `TrashList` |
| `src/components/content/stageTheme.ts` | Each stage's column colour, Lucide icon and Persian step number (`نیاز به اصلاح` is the rose side branch: no step, a return mark, no arrow out); `getStageConnector()` for the `←` flow marks |
| `src/components/content/StageGateModal.tsx`, `src/components/content/useStageMove.tsx` | The link gate of a forward move (shared overlay, Escape, double-submit guard) and the one move hook every card button uses: one write for stage + links + `publishedAt`, one undo restoring all of it |
| `src/components/content/ContentArchive.tsx`, `src/components/content/ContentLinks.tsx` | `آرشیو`: published content of earlier Jalali months, grouped by month, with month/track/platform/member/search filters; platform badges and safe `باز کردن` link chips |
| `src/utils/url.ts` | `normalizeAndValidateUrl()` (http(s) only, no login, real domain, `https://` added) and `safeHref()`, the only gate before any `href` |
| `src/constants/analyticsLabels.ts` | `ANALYTICS_METRIC_LABELS`: the English metric names of `آنالیز ماهانه`, the one allowed English UI text |
| `src/pages/` | Built modules: `DashboardPage` (داشبورد امروز), `ContentHubPage` (مرکز محتوا), `SalesFinancePage` (فروش و مالی), `CalendarPage` (تقویم ددلاین‌ها), `WebsiteProjectPage` (پشتیبانی سایت: health bar, board / `آرشیو سایت` / trash, nonce deep links) |
| `src/views/` | `LoginView`, and the module still waiting for its sprint (Wednesdays) |
| `src/utils/` (other) | Content workflow and drafts, weekly and activity feeds, message builders, shooting-day helpers |
| `src/utils/contentWorkflow.ts`, `src/utils/contentDraft.ts` | Stages and handoffs; `getContentPlatforms()` (render platforms ONLY through it), stories, publish links, stage gates (`getStageGateFields`, `needsStageGate`, `buildStageMovePatch`), the Jalali publish month (`publishedAt` → `publishDate` → local `updatedAt`) and the unique-reel quota; the drawer's draft, progressive link rules and validation |
| `src/constants/contract.ts` | Contract terms: `DEFAULT_MONTHLY_RETAINER`, `COMMISSION_RATES` (10% non-metal, 6% metal), reorder days |
| `src/components/sales/` | Sales & Finance tabs: `B2BInboxTab` (+ `CompanyProposalModal`), `SalesPipelineTab` (+ `PipelineBoard` drag and drop, `LeadCard`, `LeadTable`, `LostArchive`, `ReorderBanner`, `LeadTrash`), `LeadDrawer`, `FinanceLedgerTab` (+ `ArrearsPanel`, `RetainerPanel`, `ContractRateModal`, `LedgerOrdersTable`, `ExpensesSection`, `ExpenseTrash`, `RangeReportPanel`, `ExcelExportButton`), the referral desk (`ReferralsTab`, `CustomerReferralForm`, `MyExpensesTab`), `ExpenseModal` (`ExpenseForm` is reused by Quick Add), `DuplicateWarning`, `ContactChip`, `SalesPills`, `salesStageTheme` |
| `src/components/sales/useLeadMove.tsx`, `OrderGateModal.tsx`, `LostReasonModal.tsx`, `SalesRelayModals.tsx` | Single shared Batch 5A sales relay controller: transition matrix (`1→4`, `2→4` blocked), live permission + stale-stage guard, dirty-field merge, safe Undo, and all gate modals (`ApproveCompanyModal`, `ToWorkshopModal`, `QuoteGateModal`, `MissingInfoModal`, `ReQuoteModal`, `ReopenLeadModal`) |
| `src/components/sales/useSettlement.ts`, `useExpenseActions.ts`, `useLostRestore.ts` | The project manager's settlement writes (retainer amount always from the schedule), expense edit/delete/restore/purge by ownership, `بازگردانی به جریان` |
| `src/utils/salesWorkflow.ts` | The 4-stage desk: `normalizeSalesStage()` (legacy `catalog_sent` / `awaiting_3d_file` read as stage 1, never rewritten), the order gate, `بایگانی ناموفق` (`lostPatch`, `resolveLostInfo`, `restoreFromLostPatch`), company proposals and referral leads |
| `src/utils/leadMatch.ts` | The non-blocking duplicate warning: Persian-letter, phone and handle matching with minimum lengths; never a figure |
| `src/utils/financeSelectors.ts` | THE ledger: one context (`buildLedgerContext`) feeds the screen, the copy texts, the arrears, the range report and both workbooks. Retainer = `resolveRetainerAmount(month, settings.retainerSchedule)`, never a stored `amount`; integer commission; order and expense months |
| `src/utils/xlsxExport.ts`, `src/utils/ledgerWorkbooks.ts` | Dependency-free `.xlsx` writer (STORE zip, CRC-32, RTL sheets, inline strings, `SUM()` with cached values, neutralized formulas); the monthly and range workbooks. Only ever loaded with `import()` |
| `src/utils/finance.ts` | Toman input validation, payment sync, lead names, month keys (the ledger math lives in `financeSelectors.ts`) |
| `src/utils/leadWorkflow.ts`, `src/utils/leadDraft.ts` | Wednesday triage patches, reorder reminders, new-lead defaults; the lead drawer's draft and validation |
| `src/utils/salesTemplates.ts`, `src/utils/contactLink.ts`, `src/utils/csvExport.ts` | Referral card, monthly statement and arrears texts; phone/handle/link detection; formula neutralizing and the file download helper |
| `src/hooks/useReferralCopy.ts` | Copies a saved lead's referral card and stamps `referredAt` with a log note |
| `src/services/migrateToV4.ts` | Non-destructive v3 → v4 migration (contract fields, B2C stages, `fixedRetainers`) |
| `src/components/calendar/` | تقویم ددلاین‌ها: `calendarEvents.ts` (event aggregation, filters, UTC-safe month/week math), `CalendarMonthGrid`, `CalendarWeekView`, `CalendarDayDrawer`, `CalendarEventRow`, `GeneralTaskModal`, `useCalendarActions` (deep links, task tick/delete) |
| `src/components/siteSupport/` | پشتیبانی سایت: `useSiteTicketActions` (THE controller: permission checks against the stored ticket and the member signed in now, stage check, one write per action with the drawer's edits, undo that checks again, `primaryAction` for rows), `SiteTicketBoard` (4 columns, `SiteArchiveList`, `SiteTrashList`), `SiteSupportDrawer` (also opened in place on the dashboard), `SiteTicketCreateForm` (page and `+ ثبت سریع`), `SiteTicketGates` (delivery gate, revision modal), `SiteHealthBar` |
| `src/utils/siteSupport.ts` | The ticket engine: `normalizeSiteTicket` (lossless legacy reading, داوری remap), `applySiteTicketPatch`, `undoSiteTicketChange`, selectors (board, archive by Jalali month of `completedAt`, trash), overdue only in stages 1–2, stage patches, `checkDeliveryGate`, revision rounds, drafts, `renewalCountdown`, strict backup checks |
| `src/components/website/WebsiteParts.tsx` | Small shared pieces (toolbar, trash list, item actions, link and member chips) used by پشتیبانی سایت and چهارشنبه‌ها و دانش |
| `src/utils/websiteProject.ts`, `src/utils/websiteTemplates.ts` | The live project; `buildSiteMonthlyReport` (`کپی گزارش پشتیبانی این ماه`, no Toman) |
| `src/utils/channelGrowth.ts`, `src/components/growth/`, `src/components/wednesdays/ChannelGrowthCard.tsx` | Weekly channel growth: baseline, Wednesday (`sessionKey` upsert) and off-cycle readings, chronological deltas (`—` on an empty or zero reference), the Wednesday card, the trend in `آنالیز ماهانه`, `useChannelGrowthActions` |
| `src/utils/reportWorkbooks.ts`, `src/components/content/PublicationScheduleExport.tsx` | `جدول انتشار` (`دانلود جدول انتشار` in مرکز محتوا), `روند رشد`, and the 3-sheet `خروجی پکیج جامع ماهانه کارفرما` (ledger parity with `financeSelectors.ts`), all through `xlsxExport.ts` |
| `src/components/content/ReserveBank.tsx` | `ذخیره‌ها`: parked `محتوای ذخیره` of both tracks; `ارسال به صف انتشار` for بیک‌محمدلو |
| `src/services/seedSiteSupport.ts`, `src/services/seedGrowth.ts` | Relative-date demo tickets (every stage, one legacy داوری revision, one archived, one trashed, zero cost) and health bar; the growth baseline and readings |
| `src/utils/tasks.ts` | General task helpers shared by the dashboard and the calendar (done toggle, new task) |
| `src/services/migrateToV5.ts` | Non-destructive v4 → v5 migration (milestones join `pages`, deliverable status, revision fields, per-item `deletedAt`) |
| `src/services/schema.ts` | Pure `DB_VERSION`, `MIGRATIONS` chain and shape check, shared by `db.ts` and JSON backups; `hasValidContentFields()` checks content platforms and the optional links and `publishedAt` |
| `src/services/migrateToV6.ts` | Non-destructive v5 → v6 migration (meeting action items become linked general tasks, triaged companies, Phase 0 regrouped with due date and note) |
| `src/pages/WednesdaysWikiPage.tsx` | چهارشنبه‌ها و دانش: three sub-tabs, consumes `pendingWednesdaysTab` |
| `src/components/wednesdays/` | `WednesdayMeetingTab` (+ `MeetingPulseCards`, `useMeetingSession`), `PhaseZeroTab` + `PhaseZeroItemModal`, `WikiTab` + `WikiArticleModal` |
| `src/utils/meetingSession.ts`, `src/utils/meetingPulse.ts`, `src/utils/meetingTemplates.ts` | Target Wednesday, session lists and decisions; the live sales/content/site-support pulse (`includeFinance`, `includeSite`); the copied minutes |
| `src/utils/passwordGuard.ts` | The one password/login detector, used by the Website and Wiki forms and the content links (it lets real share links with query strings through) |
| `src/utils/wikiText.ts`, `src/constants/contractSummary.ts` | Wiki body blocks, safe links and copy text; the contract summary article built from `contract.ts` |
| `src/components/monitor/` | PM-only view, lazily loaded: `pmMetrics.ts` (workload, delay radar, B2B sourcing), `StealthPmMonitor.tsx`, `useMonitorTrigger.ts` |
| `src/utils/backup.ts`, `src/components/DataTools.tsx` | JSON backup, validated restore, clean start; their menu rows and dialogs (mounted at the layout root) |
| `src/components/useDataTools.tsx` | The data-tools hook: backup, restore, clean start and the `ریست داده‌های آزمایشی` demo reset, with their confirm dialogs |
| `src/components/wednesdays/useCompanyTriage.ts` | Approve/reject a company in صندوق شرکت‌ها or the meeting: saves the lead and this week's minutes together, one undo for both |
| `src/utils/sort.ts` | `compareSortValues()`: table sorting that keeps empty values at the bottom in both directions |
| `src/utils/urgentFeed.ts` | `کارهای فوری و امروز`: the one selector behind the dashboard banner, KPI #1 and its list (overdue, due today, content waiting on an approval or a fix; one row per record, highest tier). It replaced `utils/weeklyFeed.ts`; `utils/activityFeed.ts` now holds only `leadStageLabel` |
| `src/utils/permissions.ts`, `src/hooks/usePermissions.ts` | Ownership rule: the project manager changes every assigned record, a member only their own (checked against the STORED assignee); creating is open. `canMutate` while rendering, `ensureCanMutate` before every write, undo and restore; banner and toast texts. Late work reads the signed-in member from `getPageMember()` in `services/session.ts`. Also the Batch 3 sales matrix: `hasFullSalesAccess`, `salesTabsFor` / `resolveSalesTab`, `canMutateLead`, `leadPatchRefusal` (settlement and settled-order locks), `canTriageCompany`, `canChangeContractRate`, `isOwnExpense`, `expensePayerOptions`, `canUseFullBackup` |
| `src/components/UserAvatar.tsx` | Geometric member emblems (sky sphere with equator and meridian, emerald cube, amber prism) with `tone` `default` / `dark` / `inverted`; always titled with the member's name |
| `src/components/TaskCheckbox.tsx`, `src/components/TaskDescription.tsx`, `src/components/ReadOnlyBanner.tsx` | The lockable task checkbox, a general task's clamped description with `نمایش بیشتر` / `بستن`, the `فقط مشاهده` banner of read-only drawers and forms |
| `src/components/calendar/GeneralTaskForm.tsx` | The one general-task form (title, optional description, area, assignee, date, weight), used by `GeneralTaskModal` and Quick Add |
