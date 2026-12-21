# SPEC.md — Product Blueprint (Sprints 1–5, Batches 1–4)

Internal operations panel for a 3-person agency serving one client: a 3D printing workshop.
It covers content production (Instagram, Bale, Telegram), B2B/B2C sales with commission tracking, and website delivery.
Engineering and UI rules are in `CLAUDE.md` and always apply.

## 1. Team Members

Three users with equal access across all main modules, except فروش و مالی (Batch 3, section 3.4), which has three
views: the whole module for `بیک‌محمدلو` and `داوری`, and a non-financial referral desk for `جهانگیری`; and
پشتیبانی سایت (Batch 4, section 3.5), which exists only for `بیک‌محمدلو` and `جهانگیری`.

| Name | `id` | `role` | Responsibilities |
| --- | --- | --- | --- |
| `بیک‌محمدلو` | `beik` | `pm` | Project Manager: scripts & trends, QA, Instagram/Bale/Telegram replies, client liaison |
| `داوری` | `davari` | `member` | B2B sales follow-up, finance & commission tracking, 50% of video editing/shooting |
| `جهانگیری` | `jahangiri` | `member` | Uploads & captions (Instagram/Bale/Telegram), content analytics, 50% of video editing/shooting, site support |

`role` is an internal field. It is never shown in the UI, and every screen outside فروش و مالی has the same layout and
features for all 3 users. Elsewhere the one thing it changes is ownership: the project manager may change every assigned record (tasks, Phase 0,
content, leads, website items), a member only the ones assigned to them, and someone else's record opens read-only.
Anyone may create a record for anyone, and shared records stay editable by all (see CLAUDE.md, Symmetry & Discretion).
The read-only texts name only the record's owner, never a role: `فقط مشاهده — مسئول این مورد «[نام]» است.` (banner),
`مسئول این کار «[نام]» است` (locked checkbox) and `مسئول این مورد «[نام]» است` (refusal toast). Each member has a
geometric emblem instead of a photo: `بیک‌محمدلو` a sky sphere, `داوری` an emerald cube, `جهانگیری` an amber prism.

## 2. Sprint Plan

Sprint 1's scope was specified by the team. The split of the later sprints is a proposal and can be reordered.

| Sprint | Scope | Status |
| --- | --- | --- |
| 1 | Foundation: tooling, utilities, date picker, types, repository, context, login, app shell, placeholders | Done |
| 2 | مرکز محتوا: dual-track board, shooting day, monthly analytics; داشبورد امروز and `+ ثبت سریع` | Done |
| 2.5 | Polish: Story rotation folded into the lightweight track, page alignment, tab strips, focus and selection states | Done |
| 3 | فروش و مالی: B2B pipeline, fast B2C logging, ledger, settlement, CSV export | Done |
| 4 | تقویم ددلاین‌ها (monthly and weekly views across every module) and پروژه سایت (archivable, read-only once delivered) | Done |
| 5 | چهارشنبه‌ها و دانش (Wednesday meeting, Phase 0, Wiki) and the Stealth PM Monitor: the final sprint | Done |
| Batch 3 | فروش و مالی overhaul: 3-role views, 4-stage desk with order gate, `بایگانی ناموفق`, contract schedule, arrears, range report, `.xlsx` | Done |
| Batch 4 | Content relay with production gate and `ذخیره‌ها`; dashboard drawers in place; weekly channel growth; `جدول انتشار` and the 3-sheet employer package; پروژه سایت → پشتیبانی سایت | Done |
| Batch 5A | Automated 4-stage sales relay (`contactOwnerId`, gate modals, strict `1→4`/`2→4` blocking, `hasWorkshopHistory` delete guard, `reQuoteCount`, stale-stage guard, safe Undo) | Done |

## 3. Core Modules

### 3.1 داشبورد امروز (Dashboard)
Subtitle: `کارهای فوری و امروز در یک نگاه`. One selector (`buildUrgentFeed`) feeds the welcome banner, the first KPI
and the list, so the three always agree.
- Welcome banner: the member's urgent count with its overdue share, or a calm message when nothing is urgent. It never
  speaks of "this week".
- Three KPI cards (`grid-cols-1 md:grid-cols-3`):
  - `کارهای فوری من`: the member's urgent items, a rose `X گذشته از ددلاین` pill when any are overdue, and
    `X مورد امروز انجام شده` below (`همه موارد فوری رسیدگی شده` when nothing is left).
  - `سهمیه ریلز این ماه`: 4–6 Reels per Jalali month. A reel published on three platforms counts once.
  - `جلسه چهارشنبه بعدی`.
- `کارهای فوری و امروز`: one list across general and meeting tasks, content, sales follow-ups, website items and open
  Phase 0 items. An item is in when it is overdue, due today, or a content card in `نهایی‌سازی سناریو`,
  `تایید بیک‌محمدلو` or `نیاز به اصلاح` whatever its date. Each record appears once, in its highest tier, sorted overdue
  (oldest first), then waiting, then today. Toggle `کارهای من` (default) / `همه تیم`. General tasks tick off in place
  (with undo) and show their description; every other row opens its record. `مشاهده کل هفته در تقویم` opens the calendar
  in its weekly view (`#/calendar?view=week`).
- Batch 4: each row has one stage-aware button (the content relay's next step; for a site ticket `شروع انجام`,
  `تحویل کار` with a `بازنگری N` pill, or `بررسی و تایید` for بیک‌محمدلو in stage 3 with `در انتظار بررسی اولیه` /
  `ارسال‌شده به کارفرما`; `مشاهده` when it is read-only). Content, lead and site rows open their drawer in place on the
  dashboard; a drawer closes while rendering the moment its record is gone or no longer the member's to see (no lead
  drawer without full sales access, no site drawer without پشتیبانی سایت). The lead drawer has follow-up pills
  `فردا`, `۳ روز دیگر`, `هفته آینده`. Site tickets and `سایت` tasks are in the feed only for the members who see
  پشتیبانی سایت.
- Next workshop shooting day: Jalali date, countdown, scripts in `آماده آفیش`, and a shortcut to its checklist.
- No team activity feed and no sales-leads card: the activity log is still kept on every record.
- Prominent, mobile-first `+ ثبت سریع` button: a B2B company, an urgent page/site customer (`معرفی مشتری` on the
  referral desk, handed to `داوری`), a content idea, a general task, or an expense.
- On the referral desk the list and the calendar leave out sales follow-ups and the workshop queue (section 3.4).
- Same layout and features for all 3 users. It opens on the signed-in member's own work (`همه تیم` shows everyone's),
  and someone else's task cannot be ticked off from here (ownership, section 1).

### 3.2 تقویم ددلاین‌ها (Master Jalali Calendar)
- Monthly and weekly Shamsi views.
- Aggregates content stage deadlines and publish dates, sales follow-ups, website milestones and Wednesday meetings.
- Category colors and an assignee filter.

**Event rules (Sprint 4, `src/components/calendar/calendarEvents.ts`)**
- Content (indigo): the stage deadline of unpublished items only; the publish date of every live item, shown done
  once published; shooting days with their script count.
- Sales (emerald): follow-ups of open leads (stages 1–3, never the inbox or the archive); reorder reminders of live
  stage-4 orders that were not dismissed. Left out entirely on the referral desk.
- Website (sky, Batch 4): the tickets of پشتیبانی سایت with a due day, and `سایت` tasks, only for the members who see
  the module (otherwise neither the events, the `سایت` pill nor the trashed `سایت` tasks). Stage 3 and 4 are muted and
  never overdue; a ticket of `آرشیو سایت` shows with the archive toggle and opens over that tab.
- General (amber): general tasks (`tasks`, filed by their `area`) and `جلسه چهارشنبه صبح`, projected onto every
  Wednesday on screen without being stored. The meeting lists the whole team, so a member filter keeps it.
  Since Sprint 5, Phase 0 items with a due date join this category too; they and the meeting open the matching
  tab of چهارشنبه‌ها و دانش.
- Overdue = the day has passed, the item is not done, and it is not the recurring meeting. Done items stay visible,
  muted, and are never overdue. Soft-deleted records and nested items never appear.
- The archive toggle appears only while tickets of `آرشیو سایت` fall in the period on screen.
- Weekdays are read from a UTC date (`jalaliWeekdayIndex`), Saturday = 0 to Friday = 6; month lengths come from
  `jalaali-js`, so a leap Esfand has 30 days (1403, 1408) and other years 29.

### 3.3 مرکز محتوا (Content Hub — Instagram, Bale, Telegram)
**Dual-track Kanban (`بورد تولید`)**
- Full Reels track: `ایده و سناریو` → `نهایی‌سازی سناریو` → `آماده آفیش` → `در حال تدوین` → `تایید بیک‌محمدلو` →
  `نیاز به اصلاح` → `آماده انتشار` → `منتشر شده`. The stage id stays `script_approval`; its buttons read
  `ارسال به نهایی‌سازی سناریو` and `نهایی شد ← آماده آفیش`.
- Lightweight track `مسیر سبک (بله، تلگرام و استوری)`, for Bale/Telegram posts and planned Instagram stories:
  `ایده و متن` → `تایید بیک‌محمدلو` → `آماده انتشار` → `منتشر شده` (Batch 4: four stages).

**Relay (Batch 4, `contentWorkflow.ts`)**
- Creating is decluttered: no `مسئول فعلی`, `تدوینگر`, revision note or date; a new idea has no deadline and no
  publish day, so it is never overdue. A stage-1 card has `حذف` (its creator or بیک‌محمدلو, with undo).
- Every move, forward or backward, hands the card to the next stage's owner in the same write (`getStageOwnership`):
  ideas → بیک‌محمدلو; `آماده آفیش` → `مسئول روز آفیش` with `deadline = shootDate`; `در حال تدوین` → `تدوینگر`
  (داوری / جهانگیری) with `deadline = editDeadline`; `تایید بیک‌محمدلو` → بیک‌محمدلو; `نیاز به اصلاح` → the editor;
  `آماده انتشار` → جهانگیری with the target day. One undo restores all of it, drawer edits included.
- Production gate (`نهایی‌سازی سناریو → آماده آفیش`, on the board, the drawer and its stage dropdown): shoot owner,
  editor, `shootDate` (the next shooting day still ahead, else today), `editDeadline`, and a target day or
  `محتوای ذخیره`; `shootDate <= editDeadline <= publishDate`.
- `لینک فایل خام` or `تحویل دستی` (`rawFileHandedOffManually`) at `در حال تدوین`; unticking asks for the link again.
- `محتوای ذخیره`: approved in `تایید بیک‌محمدلو`, it parks in `ذخیره‌ها` (both tracks) without a date, outside the quota,
  the feed and the calendar. Only بیک‌محمدلو releases it (`ارسال به صف انتشار`), to جهانگیری, with undo.
- `تاریخ نهایی بارگذاری` (`publishedAt`) is editable on a published card (local today by default, never ahead); it
  decides the month in `آرشیو` and in `جدول انتشار`.
- `دانلود جدول انتشار` (everyone): the month's published days, reels vs light per platform, story links optional.
- Columns (`src/components/content/stageTheme.ts`): each has its own colour, a tinted body and border, and a header with
  a Persian step number, a Lucide icon, the stage name and a count. A `←` mark between columns shows the flow (RTL).
  `نیاز به اصلاح` is a rose side branch with a return mark and no step number and no arrow out of it. The board
  scrolls sideways smoothly and snaps to columns.
- A new card always starts at the first stage: the drawer has no stage picker when creating, and says
  `محتوای جدید در مرحله اول مسیر تولید ثبت می‌شود.`

**Fields**
- `stageDeadline` and `publishDate` (ISO).
- `platforms`: any of Instagram, Telegram and Bale on either track. Every view reads them through
  `getContentPlatforms()` (valid, deduplicated, fixed order, never empty). A light-track card on Instagram is a story.
- Links only, no video uploads (`src/utils/url.ts`: http(s) only, no login inside, a real domain; `https://` is
  added to a bare address). Every link has a safe `باز کردن` button, which still works on a read-only card.
  - `لینک نمونه / مرجع` (`referenceLink`): optional, always shown, also in `+ ثبت سریع`.
  - `لینک فایل خام` and `لینک خروجی نهایی` (Reels): shown from `در حال تدوین` and `تایید بیک‌محمدلو` on, or once filled.
  - `لینک انتشار [پلتفرم]` (`publishLinks`): one per ticked platform once published. Unticking a platform drops its
    link; a story's link is optional.
  - Clearing a link stores nothing (the field is removed).
- `publishedAt`: the day the card reached `منتشر شده`; cleared if it moves back (its links are kept).
- Cover/graphic status: `نیاز ندارد` / `سفارش به طراح` / `تحویل شد`.
- Revision count.
- "کپی سناریو برای کارفرما" button.
- Workshop pre-print prep note (what must already be printed before shooting).

**Stage gates (Batch 2)**
- A forward move asks for the links it needs, in one dialog (`StageGateModal`), and is saved in one write with them;
  the undo restores the stage and every link and date. The dialog is skipped when the links are already there.
  - Reels → `در حال تدوین`: the raw file link.
  - Reels → `تایید بیک‌محمدلو` or later: the final export link (and the raw one).
  - → `منتشر شده`: one publish link per platform (a story's is optional); `publishedAt` = today.
- Moving back, and sending a card to `نیاز به اصلاح`, never asks. Every way forward is gated: card buttons, the drawer,
  and `انتقال به تدوین` in `روز آفیش کارگاه`. In the drawer a link the current stage needs cannot be cleared, and a
  platform newly ticked on a published card needs its link.

**Archive (`آرشیو`)**
- A card's publish month is its `publishedAt`, else `publishDate`, else the local day of `updatedAt` (Jalali months).
- Board and list show unpublished cards and this month's published ones. Published cards of earlier months move to
  `آرشیو` (a third view with a count, beside board and list; the track switcher hides there), grouped by month,
  newest first. Filters: month, track (`همه مسیرها` / `ریلز` / `سبک`), platform, member and search. Each row shows the
  title, platforms, publish day, link chips and the member's emblem, and opens the drawer. A deleted card goes to
  `سطل زباله`; restored, it returns to the archive.

**Sub-views**
- `روز آفیش کارگاه` checklist.
- Monthly analytics entry form (`آنالیز ماهانه`). Its metric names are in English on purpose (Total Views, Total
  Reach, Total Engagement, Net Growth; per platform Views, Reach, Engagement, Followers or Members, DMs & Orders,
  Top Content, Key Insight), isolated left-to-right; see CLAUDE.md. `Top Content` lists every published card of the
  month on that platform, archived ones included.
- Client report (`کپی خلاصه آمار برای گزارش کارفرما`): after the figures, `محتواهای منتشرشده این ماه` lists each card of
  the month with its links (`اینستاگرام: … | تلگرام: … | بله: …`); a story without a link reads `عنوان (استوری)`. The
  section is left out when nothing was published, and the button works with published cards even before any figures.

### 3.4 فروش و مالی (Unified Sales & Finance)
**Who sees what (Batch 3, `src/utils/permissions.ts`)**

| | `بیک‌محمدلو` | `داوری` | `جهانگیری` |
| --- | --- | --- | --- |
| Sidebar label | `فروش و مالی` | `فروش و مالی` | `معرفی مشتری و هزینه‌ها` (mobile `معرفی`) |
| Sub-tabs | inbox, `میز فروش`, ledger | inbox, `میز فروش`, ledger | inbox, `معرفی مشتری (پیج و پیام‌رسان)`, `هزینه‌های من` |
| Approve / reject a company | yes | yes | no (sees `در انتظار تصمیم جلسه`) |
| Edit / delete a pending company | any | his own proposals | his own proposals |
| Pipeline leads | all | his own; beik's read-only with the banner | never opens |
| `تسویه کارفرما`, `ثبت تسویه`, `تسویه همه پورسانت‌های آماده ماه`, `تغییر نرخ قرارداد` | yes | read-only pill | — |
| A settled order's amount, print type, date, stage, deletion | yes | locked (`تسویه‌شده با کارفرما`) | — |
| Expenses | all; any payer | creates (himself or `صندوق تیم`); edits his own | creates (himself only); sees and edits his own |
| Range report, `.xlsx` | yes | yes | no |
| Full JSON backup, restore, clean start, demo reset (`DataTools`) | yes | no (hidden & refused) | no (hidden & refused) |

Every write and every undo is checked again with the member signed in at that moment. Refusals name the record's
owner (or `بیک‌محمدلو` for settlement); nothing ever says "no access". No Toman figure of an order, a commission, the
retainer or another member's expense reaches `جهانگیری` anywhere: his dashboard and calendar leave out sales
follow-ups, the meeting pulse and minutes leave out finance, and the activity log only shows inside the record
drawers, which he cannot open for a lead.

**صندوق شرکت‌ها (B2B)**
- `+ معرفی شرکت جدید`, open to all three, with a non-blocking duplicate warning (below). Companies wait here and in the
  Wednesday section `شرکت‌های در انتظار تصمیم این هفته` (both read the same live list).
- `تایید ← میز فروش`: stage 1 with `داوری`, as a company, follow-up tomorrow; works on any day. `رد کردن` opens the
  reason dialog and moves the company to `بایگانی ناموفق`. One undo per decision; the session's minutes record it.
- A trashed proposal stays in `سطل زباله`, apart from the archive; the referral desk sees only its own.

**میز فروش: four stages (`src/utils/salesWorkflow.ts`)**
- `۱. تماس و پیگیری` → `۲. در انتظار کارگاه` → `۳. اعلام قیمت و نهایی‌سازی` → `۴. سفارش قطعی`. Columns look like the
  content board: coloured header, Persian step number, Lucide icon, count and `←` connectors. Badges: `شرکتی`
  (navy, Building2) and `فوری` (coral, Zap).
- Stored ids are kept; `normalizeSalesStage()` reads the legacy `catalog_sent` and `awaiting_3d_file` as stage 1.
- Stage 2 is the workshop's turn: every open lead there is an urgent item of `بیک‌محمدلو`, the employer liaison,
  with the pill `در انتظار پیگیری کارگاه`, whatever its date.
- Stage 3 has the quick actions `ثبت سفارش قطعی` and `ناموفق / بایگانی`.
- Stage 4 only through the order gate (`OrderGateModal`): amount, print type, order day (`confirmedAt`, an earlier
  valid one is kept), customer payment and, for the project manager, the client's settlement. Every way in is gated:
  buttons, drag and drop, the list and the drawer; cancelling (or a cancelled drag) changes nothing. Escape over the
  drawer closes only the gate.
- Leaving stage 4 keeps the order's fields; the order drops out of every total at once. A settled order leaves stage
  4 only by the project manager, and stays locked for everyone else wherever it stands (moved back, archived or
  trashed), so it never returns through the gate with figures nobody settled. A lead past the inbox is assigned
  only to `بیک‌محمدلو` or `داوری`.
- `کپی کارت ارجاع` from stage 2 on (always in the drawer). Reorder reminders come only from live stage-4 orders;
  `ثبت پیگیری مجدد` creates a clean stage-1 lead.

**بایگانی ناموفق**
- A view of `میز فروش` with a count, filters for reason, type and search, and `بازگردانی به جریان` (ownership
  checked): a lead returns to stage 1 for today, a rejected company to the inbox (needs the triage right); the archive
  fields are cleared.
- Reasons, one click each: `قیمت بالا`, `عدم نیاز فعلی`, `بی‌پاسخ / عدم دسترسی`, `خارج از توان کارگاه`,
  `تکراری یا نامرتبط`, `سایر` (needs a note). Stored as `lostReason`, `lostNote`, `lostAt` (local day) and
  `lostFromStage`; the source is kept. Older lost leads read as their old category, or `سایر`.
- Archived leads never count: not in the pipeline, dashboard, calendar, reorders, PM metrics or any total.

**Duplicate warning (`src/utils/leadMatch.ts`)**
- On every new company or customer, for everyone: an amber note naming the match, why (name, phone or handle) and its
  Jalali day, never a figure. Persian letters, ZWNJ and digits are normalized; a name needs 3 characters, a phone 7
  digits, a handle 4 characters. The archive is searched too, the trash never. It never blocks saving.

**معرفی مشتری (referral desk)**
- `+ معرفی مشتری جدید`: `نام مشتری / پیج`, `منبع` (اینستاگرام / تلگرام / بله / سایت), `شماره یا آیدی`, `شرح درخواست`,
  optional `یادداشت`. Creates an urgent stage-1 customer assigned to `داوری` with `submittedBy`.
- The list shows only the member's own referrals: name, source, day, request and a status without figures
  (`در حال پیگیری`, `در حال بررسی کارگاه`, `اعلام قیمت`, `سفارش ثبت شد`, `بایگانی‌شده`). Rows do not open anything and
  cannot be changed after the handoff.

**Expenses**
- `هزینه‌های من`: title, category, amount, day and note; the payer is the member. Only their own (`isOwnExpense`),
  with their own total; trash restore and permanent delete check ownership again. Their expenses still flow into the
  ledger, the range report and the Excel files of the other two.
- `+ ثبت سریع` has an expense tab for everyone (payer options as in the table).

**دفتر کل مالی و تسویه (`src/utils/financeSelectors.ts`)**
- One selector context feeds the screen, the copied statement, the arrears, the range report and both workbooks.
- Commission = `Math.round(amount × rate / 100)` with the contract's integer rate (10% non-metal, 6% metal), in whole
  Toman, never negative. An order's month is its `confirmedAt` (legacy: its settlement month, then the day it was won);
  an expense's month is its date.
- The retainer is locked: `resolveRetainerAmount(month, settings.retainerSchedule)`. The schedule starts as
  `[{ effectiveFrom: '1400-01', amount: 10,500,000 }]`. `تغییر نرخ قرارداد` (project manager only) adds a step
  `از ماه ... به بعد` (current month, or next month by default, up to 12 ahead; a positive whole amount up to 10^10;
  optional note). A step for the same month replaces it; only steps that have not started can be removed; the schedule
  is never empty and never retroactive. A stored `FixedRetainer.amount` is never read (it is synced on save).
- A month owes the retainer only while the contract is active: from the earliest month with a real record (retainer
  record, order or expense) up to the current month.
- `معوقات و طلب‌های تسویه‌نشده کارفرما`, above the month picker and independent of it: unsettled fees of earlier
  active months (unopened months included) and unsettled commissions of earlier orders, grouped by month, with
  `جمع کل معوقات` and a count, `ثبت تسویه` (project manager, with undo) and `کپی لیست معوقات برای پیگیری`. When
  nothing is owed: `همه مطالبات ماه‌های قبل تسویه شده است.`
- Toggle `صورتحساب ماهانه` | `گزارش بازه‌ای (داخلی تیم)`. The range report has presets `۳ ماه اخیر`, `۶ ماه اخیر`,
  `کل دوره` and a custom `از ماه` / `تا ماه`; KPI cards; breakdowns by expense category, source and print type with
  share bars; a month table with `جمع کل بازه`. Fees count only for active months; averages divide by the active
  months (at least one).
- Excel (`src/utils/xlsxExport.ts`, loaded on demand): `خروجی اکسل` (monthly: summary, income and orders, expenses)
  and `خروجی اکسل گزارش بازه‌ای` (`خلاصه و مقایسه ماهانه`, `تفکیک هزینه‌ها و فروش`, `ریز تراکنش‌های بازه`). Real
  `.xlsx`: right-to-left sheets, frozen header, bold header and total rows, `#,##0` money, wrapped notes, `SUM()`
  totals with cached values, formula-looking text neutralized. CSV is gone.
- Payment stage: `پیش‌پرداخت` / `تسویه کامل`; the amount received never exceeds the order.

**Why Batch 3 replaced the CSV ledger**
The old CSV showed `500000` and wrong statuses because (1) the retainer editor let any typed amount be saved as
`FixedRetainer.amount`, which the totals trusted, and (2) the retainer's amount and settled toggle were an unsaved
draft: the screen showed the draft while the CSV and the copied text read the stored record. Now the amount always
comes from the schedule, settlement is written at once (project manager only), and every output reads one selector.

### 3.5 پشتیبانی سایت (Batch 4; was پروژه سایت)
Subtitle `درخواست‌های کارفرما، اصلاحات و نگهداری سایت`. Only for `بیک‌محمدلو` and `جهانگیری`
(`canAccessSiteSupport`); for `داوری` it does not exist anywhere (CLAUDE.md, Exception 3). No Toman anywhere.
- Health bar: `لینک سایت`, `تمدید دامنه` and `تمدید هاست` (local-day countdown, amber at ≤ 30 days, rose once
  passed), `آخرین بکاپ` with `ثبت بکاپ امروز`, and an edit modal (safe http(s) link only). Both members edit it.
- Board of four stages, `فوری` first in every column:
  `۱. ثبت درخواست` (`درخواست کارفرما` by بیک‌محمدلو or `پیشنهاد تیم` by either) → `شروع انجام` →
  `۲. در حال انجام` (`بازنگری N` badge, `یادداشت اجرا`) → `تحویل کار` through the delivery gate (`لینک صفحه
  تغییریافته`, http(s) only, `javascript:` refused, OR `تغییر سراسری یا فنی`) →
  `۳. بررسی و تایید کارفرما` (بیک‌محمدلو's, never red or overdue: `ارسال‌شده به کارفرما` toggle,
  `تایید کارفرما ← انجام شد`, or `نیاز به بازنگری` with a source, a note and an optional deadline: back to stage 2
  with the next round, `ارسال‌شده` cleared) → `۴. انجام‌شده` (this Jalali month; `کپی گزارش پشتیبانی این ماه`).
- `آرشیو سایت`: done tickets approved in an earlier Jalali month (by `completedAt`, local days), grouped by month.
  `سطل زباله`: restore, and `حذف دائمی` for بیک‌محمدلو; جهانگیری sees only his own stage-1 proposals there.
- جهانگیری edits and trashes only his own stage-1 `پیشنهاد تیم`; he starts and delivers any ticket and writes
  `یادداشت اجرا` in stages 1–2; specs of a client request, stage 3, 4 and the archive are read-only for him.
- Data: tickets are the `revisions` of the one `WebsiteProject`, read losslessly by `normalizeSiteTicket()`: a
  legacy revision gets its stage from `status`, and one assigned to داوری reads as جهانگیری's (stage 3:
  بیک‌محمدلو's). `pages`, `deliverables`, `isOutOfContract` and `extraCost` are kept in storage and backups, never
  shown. `settings.siteHealth` holds the health bar.

### 3.5b Weekly channel growth (Batch 4)
- `utils/channelGrowth.ts`: a baseline (`تنظیم مبنا`, بیک‌محمدلو only) and readings of Instagram, Telegram and Bale,
  one per Wednesday session (`sessionKey`, upserted) plus off-cycle ones; deltas are chronological against the
  preceding reading (`—` on an empty or zero reference), in Persian digits.
- Logged by بیک‌محمدلو and جهانگیری; deleting a reading is بیک‌محمدلو's; داوری reads. Shown on the Wednesday card
  and as a trend in `آنالیز ماهانه`, with `روند رشد` as `.xlsx`.
- `خروجی پکیج جامع ماهانه کارفرما` (full sales access only, in `دفتر کل مالی و تسویه`): `صورتحساب مالی` (ledger
  parity with `financeSelectors.ts`), `جدول انتشار ماه` and `روند رشد و آمار ماه` (the month's first row is
  measured against the reading before it, across months).

### 3.6 چهارشنبه‌ها و دانش (Wednesdays & Wiki — 2 tabs)
- Ready-made "جلسه چهارشنبه صبح" live 2-hour role-scoped runbook (6 steps, admin-only schedule override).
- Role-scoped, ownership-governed `پایگاه دانش` (Wiki) with 6 categories, visibility hard-floors, safe links, and credential warnings.
- Legacy `چک‌لیست فاز صفر` UI tab and cross-module feeds removed in Batch 5C (Dexie store & backup validation kept for legacy JSON backups).

**Data and rules (Sprint 5, v6 + Batch 5C live 2-hour runbook)**
- One `WednesdayMeeting` per Wednesday (`date` is the canonical week-anchor day; `notes` the summary). Optional
  Batch 5C fields (`DB_VERSION = 6` unchanged): `scheduledDate`, `scheduledTime` (default `08:00`), `location`
  (default `دانشگاه`), `agendaChecks`, `customAgendaItems`. Effective schedule resolves via
  `getEffectiveMeetingSchedule()` in `src/utils/wednesdayMeeting.ts`; only بیک‌محمدلو may edit/reset it, and
  rescheduled meetings propagate to all 3 members' header, Calendar (no ghost on old Wednesday), Dashboard KPI, and
  safe copied minutes.
- Six role-scoped live runbook steps (120 minutes total, with an admin-only weekly PM checklist):
  1. `گزارش ۵ دقیقه‌ای کارها`: tasks-only (`WeeklyTask`), `انجام‌شده این هفته` (emerald completion date, never overdue) vs `انجام‌نشده و عقب‌افتاده` (active carry-over vs archived session scope), direct done toggle + Undo, zero `سایت` tasks for داوری.
  2. `سناریوها و برنامه آفیش`: pre-production & review/revision items only (strictly excludes `آماده انتشار` & `منتشر شده`), grouped by creator with compact `ریلز`/`استوری`/`پست` + stage + date pills and shoot planning strip.
  3. `گزارش شرکت‌ها و فروش` (بیک‌محمدلو and داوری only; hidden & `null` for جهانگیری): reuses `ApproveCompanyModal`
     and `LostReasonModal` (`useCompanyTriage`), active Stages 1/3 follow-ups, and Stage 2 workshop leads, all with `formatMeetingDateBadge`.
  4. `آمار سوشال و تحلیل پست‌ها` (بیک‌محمدلو and جهانگیری only; hidden & `null` for داوری): clean read-only published posts reference list (type pill, publish date, safe `http(s)` platform link buttons) above `ChannelGrowthCard` (manual per-post metrics modal removed; optional `postMetrics` kept for backup compatibility).
  5. `مرور سریع پشتیبانی سایت` (بیک‌محمدلو and جهانگیری only; invisible to داوری, zero Toman): open/overdue tickets with `formatMeetingDateBadge`, awaiting client review, and renewal/backup health alerts.
  6. `صورت‌جلسه و مصوبات جلسه`: admin-only notes/create/edit/delete; category-free new action items (`عنوان کار + مسئول + مهلت انجام`, saved as `area: 'general'`; legacy `سایت` tasks show a read-only `تگ سایت` badge and block داوری). داوری and جهانگیری read-only with own-task done toggle + Undo.
- Unified Dashboard card: open upcoming meeting tasks render INSIDE `کارهای فوری و امروز` (`کارهای آینده و مصوبات`, above the calendar footer link, even when urgent/today is empty), supporting `کارهای من` and `همه تیم` scopes with zero duplicates and zero `سایت` tasks for داوری. Top KPI `کارهای فوری من` remains strictly bound to `urgentFeed`.
- Wiki (`پایگاه دانش`, `src/utils/wikiAccess.ts`): 6 categories (`faq`, `call_script`, `brand_guide`, `links`, `site_docs`, `contract`), optional `visibility` (`all` | `sales_team` | `site_social_team` | `beik_only`) with hard category floors (`contract` → `beik_only`, `call_script` → `sales_team|beik_only`, `site_docs` → `site_social_team|beik_only`), legacy missing `createdBy` → `'beik'`, ownership governance (non-admins edit/delete/restore own non-pinned notes only; pin/unpin/purge admin-only), role-safe banners/warnings (zero `هاست`/`دامنه` for داوری), `containsCredentialWarning` (no false positive on `قرمز`/`بدون رمز`/`compass`), and `isSafeHttpUrl`.
- `کپی صورت‌جلسه امن برای گروه` (`buildSafeWednesdayMinutes` in `src/utils/wednesdayMeeting.ts`) includes effective
  weekday/date/time/location, notes, and non-`سایت` action items grouped by assignee — ZERO Toman figures, ZERO sales
  commission pulse, and ZERO `سایت` tasks or site support details.
- Phase 0 has four areas (`آماده‌سازی کارگاه`, `محتوا و هویت بصری`, `فروش و کاتالوگ`, `سایت و زیرساخت`), an
  optional due date and a note, and a `سطل زباله`.
- The Wiki refuses any text that looks like a password or a login (`src/utils/passwordGuard.ts`, shared with پشتیبانی
  سایت and the content links). The contract summary is built from `src/constants/contract.ts` when the data is created: the commission
  rates and the content terms, but no Toman figure (the whole team reads it, and the fee follows `تغییر نرخ قرارداد`
  in فروش و مالی).
- Data tools (profile menu and `بیشتر` drawer): JSON backup, validated restore (older backups are migrated, newer
  ones refused), `پاکسازی برای شروع واقعی` (keeps the three members, the contract terms and the `beik_only` contract
  summary), and `ریست داده‌های آزمایشی`. All four carry or overwrite every record (including financial figures and site
  tickets), so ALL four are strictly locked to `بیک‌محمدلو` (`canUseFullBackup` and `canResetDemoData`; the entire
  menu section and its dividers are hidden for `داوری` and `جهانگیری`, and every handler/post-`await` re-checks the
  live signed-in member). A restore checks the Batch 3–5C fields strictly: prototype-pollution keys, archive reason,
  days, team members, non-negative amounts, `commissionPercent` (`0..100`), valid contract schedule, content relay
  fields, growth readings, site tickets/health bar, meeting schedule/checklist, wiki category visibility hard-floors,
  and safe `http(s)` URLs. `keepSiteData` remains as defense-in-depth inside `withSiteGuard`.
  A shooting day may have no date (`date: null`) until one is chosen.

### 3.7 Stealth PM Monitor (`role === 'pm'` ONLY)
- Strictly absent from the sidebar, mobile nav and dashboard, so it NEVER leaks during Wednesday screen-shares.
- Opens ONLY when signed in as `بیک‌محمدلو` (`role === 'pm'`), by either:
  - `Alt+Shift+P` on desktop, or
  - 5 rapid taps on the subtle footer version label `نسخه ۱.۰` (mobile and desktop), NOT on the profile avatar button.
- Displays:
  - Weighted weekly workload balance across all 3 members (`TaskWeight`).
  - Silent bottleneck radar: items stuck for more than 48 hours in one stage (`stageEnteredAt`) or overdue.
  - Monthly company-sourcing count (`suggestedBy` + `createdAt` on B2B leads).
- For any other user the triggers do nothing at all, with no message.
- Built in Sprint 5 (`src/components/monitor/`): also `Ctrl+Alt+P`; shortcuts are ignored while typing. The open
  state lives only in memory (no route, storage or log) and resets when the member changes. The view is a
  separate, lazily loaded chunk mounted only for the PM, with hash-only file names.
- Workload weights: unpublished Reels 3, unpublished lightweight post 1, open lead 2, site ticket in stage 1 or 2
  2, open task or Phase 0 item 1. Scope `این هفته و معوقه‌ها` keeps dated items due by
  Friday, overdue included. Status compares each member with the team average (above 125%, below 75%).
- Radar: content (not ideas, not published) and leads (not in the inbox, not won or lost) are stuck after 48 hours in
  their stage, unless a lead's follow-up is still ahead or a ready-to-shoot Reel has a shooting day ahead. Site
  tickets (stages 1–2 only), tasks and Phase 0 are flagged only once overdue: they have no stage clock of their own.

## 4. Architecture

### 4.1 Data flow
```
View ──useApp()──▶ AppContext ──▶ db (async repository) ──▶ localStorage
  ▲                    │                  │
  └──── re-render ◀────┴── subscribe() ◀──┘   (also fires when another tab writes)
```
- `db.ts` is the only module that knows about `localStorage`. Swapping it for a remote backend later must not touch a view.
- Every mutation re-reads the stored data first, so two open tabs do not overwrite each other's records.
- `update()` stamps `updatedAt`, appends to `activityLog`, and resets `stageEnteredAt` whenever `stage` changes.

### 4.2 Storage keys
| Key | Content |
| --- | --- |
| `workshop-panel:db` | The versioned `Database` object |
| `workshop-panel:db-backup` | Last raw data kept before a reset or a failed migration |
| `workshop-panel:session` | The signed-in member's id only |

### 4.3 Versioning
1. Stored `version` equals `DB_VERSION` and the shape is valid → use it.
2. Older version and a full chain exists in `MIGRATIONS` → migrate and save.
3. Anything else (no migration path, newer version, corrupt data) → back up the raw value, then reseed.

### 4.4 Entities (`src/types/index.ts`)
Every stored entity extends `BaseEntity`: `id`, `createdAt`, `updatedAt`, `createdBy`, `deletedAt`, `activityLog`.

| Collection | Entity | Module |
| --- | --- | --- |
| `tasks` | `WeeklyTask` | Dashboard |
| `content` | `ReelsContent` or `TextContent` | Content Hub |
| `shootingDays` | `ShootingDay` | Content Hub |
| `analytics` | `MonthlyAnalytics` | Content Hub |
| `leads` | `B2BLead` or `B2CLead` | Sales & Finance |
| `ledger` | `RevenueEntry` or `ExpenseEntry` | Sales & Finance |
| `fixedRetainers` | `FixedRetainer` (one per Jalali month: settled flag and note; its `amount` mirrors the schedule) | Sales & Finance |
| `settlements` | `SettlementCycle` | Sales & Finance |
| `websiteProjects` | `WebsiteProject` (its `revisions` are the site tickets; legacy `pages`, `deliverables` kept) | Site Support |
| `meetings` | `WednesdayMeeting` | Wednesdays |
| `phaseZero` | `PhaseZeroItem` | Wednesdays |
| `wiki` | `WikiArticle` | Wednesdays |

`settings` also holds the optional `retainerSchedule` (Batch 3), `channelGrowthBaseline`, `channelGrowthSnapshots`
and `siteHealth` (Batch 4). `DB_VERSION` stays 6: every Batch 2, 3 and 4 field is optional, so v6 data and backups
load unchanged.

### 4.5 Routing
Hash routes (`#/dashboard`, `#/calendar`, `#/content`, `#/sales`, `#/website`, `#/wednesdays`) held in `AppContext`.
Refresh and the browser's back button work without a router dependency or server configuration.

## 5. Before Real-World Use
Sprint 1 authentication is for local testing only. These must change before the panel holds real data:
- Demo passcode `1234` is shared and visible on the login screen.
- The quick user-switcher lets anyone act as any member, which also defeats the PM-only restriction on the monitor.
- `localStorage` is per browser: the three members do not share data until a backend is added.
- Amounts, companies and percentages in the seed are invented examples.
