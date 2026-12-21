# HANDOFF.md — Claude Code → Antigravity (from Batch 5)

Read this, then `CLAUDE.md` (rules, invariants, glossary, full code map) and `SPEC.md` (product spec). This file only
adds what those two do not say: the verified state, the traps, and what comes next.

## 1. Verified baseline (Pre-Launch Final Polish & DataTools Security Lock)
- Done: Sprints 1–5 + 5.5, Batches 1–5A + 5B + Excel polish + 5C + Final Polish + Deep Audit (`check-audit.mts`) + Pre-Launch Lock (`بیک‌محمدلو`-only DataTools, clarified settlement UI & atomic batch settle with Undo, forward-rescheduled `WednesdayKpi`). `DB_VERSION = 6`, unchanged on purpose (every Batch 2–5 field is optional; `phaseZero` store/backup validation kept for legacy JSON backups).
- `tsc --noEmit`: 0 errors. `oxlint`: 0 errors, 10 old warnings (never add one). `vite build`: clean, hash-only chunks.
- Local git repository (no remote; latest commits: `8b5d3d8` Batch 5A, `36a10f7` Batch 5B, `78c17d8` Excel polish, `09554f7` Batch 5C, `163f81b` Deep audit; Pre-Launch Polish ready to review/commit).
- Note: Zero `مدیر پروژه`, zero `سرتیم`, and zero active `چک‌لیست فاز صفر` tab strings anywhere in `src/` or `dist/`.

## 2. Non-obvious gotchas
### 2.1 Field names (prompt wording → code)
| Prompt / UI | Code | Note |
| --- | --- | --- |
| stage deadline | `stageDeadline` | set by the relay; free only in `idea`, `script_approval`, `team_review`, `needs_revision` |
| target publish day | `publishDate` | `null` on a parked reserve |
| `تاریخ نهایی بارگذاری` | `publishedAt` | set on `منتشر شده`, cleared on moving back; decides the Jalali month |
| `مسئول روز آفیش` / `تدوینگر` | `shootAssigneeId` / `editorId` | editor is داوری or جهانگیری |
| shoot / edit days | `shootDate` / `editDeadline` | `shootDate <= editDeadline <= publishDate` |
| `محتوای ذخیره` | `isReserveContent` | parked = reserve in `ready_to_upload` without a day |
| `تحویل دستی` | `rawFileHandedOffManually` | lifts the raw-link requirement |
| "SalesDrawer" | `LeadDrawer` (`components/sales/`) | draft and validation in `utils/leadDraft.ts` |
| site tickets | `websiteProjects[0].revisions` | read via `normalizeSiteTicket()`, write via `applySiteTicketPatch()` |
| channel growth | `settings.channelGrowthBaseline`, `settings.channelGrowthSnapshots` | settings, not a collection |
| site health bar | `settings.siteHealth` | |
| contract fee | `settings.retainerSchedule` | never `FixedRetainer.amount` |
- Stage ids are older than their labels: `script_approval` = `نهایی‌سازی سناریو`, `ready_to_upload` = `آماده انتشار`.
  Labels come only from `src/constants/labels.ts`.
- Legacy reading is lossless and never rewrites storage: `normalizeSalesStage()`, `normalizeSiteTicket()` (a ticket
  assigned to داوری reads as جهانگیری's, or بیک‌محمدلو's in stage 3). Legacy `isOutOfContract` / `extraCost` and the
  old `pages` / `deliverables` stay in storage and backups, never shown.

### 2.2 Writes
- One write and one undo per action: content moves through `useStageMove`, leads through `useLeadMove`, site tickets
  through `useSiteTicketActions`. Never change a `stage` with a bare `update()` from a component.
- Every write and every undo checks permission again with the member signed in NOW (`ensure*`, `getSignedInUser()`,
  `getPageMember()`), against the STORED record, never the render-time copy.
- Stale-draft rule: a drawer writes only the fields the member changed since opening; an empty patch closes without
  a write. Done in `SiteSupportDrawer` (`siteTicketDraftPatch({ ...ticket, ...savedDraft }, draft)`) and
  `ContentDrawer` (`draftToEditPatch(stored, draft, links, canPlan, savedDraft)` in `utils/contentDraft.ts`) and
  `LeadDrawer` (`draftToLeadPatch(..., { canSettle, saved: savedDraft })` in `utils/leadDraft.ts`).
- `undoSiteTicketChange` skips any key edited after the write it undoes.
- No `setState` in `useEffect`: drawers auto-close by deriving during render; deep links carry nonces.
- `src/services/seed.ts` has CRLF line endings; every seed date is relative to `new Date()`.

### 2.3 Three-role isolation (decided ONLY in `src/utils/permissions.ts`)
| Area | بیک‌محمدلو (`beik`) | داوری (`davari`) | جهانگیری (`jahangiri`) |
| --- | --- | --- | --- |
| فروش و مالی | full + employer settlement | full | referral desk; zero Toman of orders, commission, retainer, others' expenses |
| پشتیبانی سایت | everything | does not exist anywhere | proposals, start, deliver; read-only specs otherwise |
| Backup / restore / clean start | yes | yes, but `keepSiteData()` keeps site data | hidden and refused |
- داوری's "nowhere": nav, route clamp, dashboard, calendar (events, `سایت` pill, `سایت` tasks, their trash), meeting
  pulse and minutes, `+ ثبت سریع`, the task form's `سایت` chip. A `سایت` task goes only to `SITE_EXECUTOR_IDS`.
- Zero Toman anywhere in پشتیبانی سایت, for everyone.
- Never render role names; `مدیر پروژه` appears nowhere. Refusals name the record's owner, never "no access".

### 2.4 Test suites and files outside the repo
- All test suites and the runner live in `./tests-suite/` (`check-*.mts`, the `register.mjs` + `ts-resolve.mjs` loader, `run-all.ps1`,
  which finds its folder through `$PSScriptRoot`). They import `src/` by the absolute path `D:/Amir/3dprint-panel/src/`.
  `.oxlintrc.json` ignores `tests-suite/**`, so the app's lint baseline stays at 10 warnings.
- The old pre-Batch-4 website UI was moved (not deleted) to a temp folder that a reboot or cleanup can clear:
  `C:\Users\DearUser\AppData\Local\Temp\claude\s\234489128550\scratchpad\old-website-ui\`.

## 3. Authoritative docs and commands
- `CLAUDE.md`: invariants, glossary, code map. `SPEC.md`: product spec (Batch 4: §3.3 relay, §3.5 پشتیبانی سایت,
  §3.5b growth and exports).
- Verify (Windows PowerShell 5.1; NEVER a blocking `npm run dev`):
  - `npx.cmd tsc --noEmit`
  - `npm.cmd run lint` (oxlint)
  - `npm.cmd run build`
  - `powershell -NoProfile -ExecutionPolicy Bypass -File .\tests-suite\run-all.ps1` (all suites × 3 zones)
  - One suite, one zone: `$env:TZ='Asia/Tehran'; node --no-warnings --import file:///D:/Amir/3dprint-panel/tests-suite/register.mjs .\tests-suite\check-b4-site.mts`
- Hygiene greps over `src/`, all must stay 0: `مدیر پروژه`, physical CSS (`ml-|mr-|pl-|pr-|left-|right-|text-left|text-right`),
  `alert(` / `confirm(`, `.slice(0, 10)`, `tracking-`, `type="date"`, `console.log`; `localStorage` only in
  `services/db.ts` and `services/session.ts`; no monitor names in `dist/`.

## 4. Known open items and a 5-minute manual QA
Open items:
1. Resolved: the wiki contract summary now describes post-launch site support and maintenance, with no costs.
   Already stored data keeps the old article text until a demo reset or a clean start, because `DB_VERSION` stays 6.
2. Resolved (Batch 5B): `ContentDrawer` now merges the live stored record with the opening draft and dirty/touched
   keys during render (`mergeContentDraftWithLive` + `filterContentPatchToDirtyKeys` in `utils/contentDraft.ts`,
   zero `setState` in `useEffect`), shows an inline concurrent-update notice banner, validates against the merged
   draft + live stage, and writes only dirty keys. Covered by `tests-suite/check-batch5b.mts`.
3. There is no `npm test`: the suites run only through `tests-suite\run-all.ps1` (2.4).

Manual QA before Batch 5 (real browser, then real Excel):
1. Sign in as each member: داوری sees no trace of پشتیبانی سایت (sidebar, `بیشتر`, dashboard, calendar, `+ ثبت سریع`);
   جهانگیری sees the referral desk and no Toman figure anywhere.
2. Content: take a reel through the production gate to `منتشر شده`; undo each move from its toast; park and release a
   reserve as بیک‌محمدلو.
3. Open `دانلود جدول انتشار`, `خروجی پکیج جامع ماهانه کارفرما` (3 sheets) and `خروجی اکسل گزارش بازه‌ای` in Excel: RTL,
   Persian text intact, `SUM()` totals equal the screen.
4. JSON backup, then restore it as داوری: site tickets and health bar stay as they were; an old v6 backup restores.
5. Mobile width (375px): 5-slot bottom bar, drawers close on Escape and backdrop, the Jalali picker shows above modals;
   the monitor opens only for بیک‌محمدلو (`Alt+Shift+P`, 5 taps on `نسخه ۱.۰`) and does nothing for the others.

## 5. Next up: Batch 5 scope (do NOT implement until the user approves)
a. Automated 4-stage sales relay:
   - a decluttered lead form;
   - `صندوق شرکت‌ها` → `مسئول تماس`;
   - `۱ → ۲`: workshop hand-off to بیک‌محمدلو with a deadline and a summary;
   - `۲ → ۳`: the quote returns to `مسئول تماس` with print type, price and notes;
   - `۳ → ۲`: a re-quote loop;
   - `فوری`: a direct-quote shortcut;
   - `ناموفق / بایگانی` kept apart from `حذف`.
b. A finance double-check (`financeSelectors.ts` stays the only source of every figure).
c. A review of `چهارشنبه‌ها و دانش`.

## 6. Antigravity starter prompt (paste as is)
```
Read HANDOFF.md, CLAUDE.md and SPEC.md in full before anything else. Then reply with:
1) a short summary of the app, the 3-role isolation rules and the invariants you must keep;
2) the open items and the "Read-Only Audit Findings" in HANDOFF.md, with what you would do about each;
3) your plan for Batch 5 (section 5), as questions where the scope is unclear.
Do NOT edit, create or delete any file, and do NOT run a dev server, until I approve Batch 5.
```

## 7. Read-Only Audit Findings
Read-only audit after Batch 4. No `src/` file was changed by it.

| # | Where | Severity | Finding | Suggested fix |
| --- | --- | --- | --- | --- |
| 1 | `src/components/sales/LeadDrawer.tsx:234`, `src/utils/leadDraft.ts:230` | RESOLVED (was Medium; 3 checks in `check-sales.mts`) | Same stale-draft overwrite as the one fixed in the content and site drawers: `draftToLeadPatch` writes every field from the drawer's copy, including `paymentStatus`, `paidAmount`, `confirmedAt` and `clientSettled` on an order. A follow-up date, note or payment changed in another tab after opening is reverted by a save here. | Same fix as `ContentDrawer`: build the patch from `savedDraft` too (the drawer already keeps it and updates it after a move, line 115) and drop every key that is equal in both. Close without a write when the patch is empty. Add a test. |
| 2 | `src/constants/contractSummary.ts:24` | RESOLVED (was Low; checked in `check-sprint5.mts`) | The wiki contract text still says `پروژه سایت` with `خارج از قرارداد` costs (open item 1). | New wording from the user; seeded wiki data needs the same text. |
| 3 | `src/types/index.ts:555`, `src/utils/passwordGuard.ts:3`, `src/constants/labels.ts:49` | Info | The other `پروژه سایت` / `خارج از قرارداد` hits are code comments and the label the wiki text uses. | None. |
| 4 | `src/components/useDataTools.tsx`, `src/components/DataTools.tsx`, `src/utils/permissions.ts` | Locked (`بیک‌محمدلو`-only) | Backup, restore, clean start, and demo reset are ALL strictly restricted to `بیک‌محمدلو` (`canUseFullBackup` + `canResetDemoData`), closing the raw JSON `siteTickets` leak and accidental demo-reset risk. Live post-`await` guards, fresh `db.load()` inside `withSiteGuard`, and auto-close on member switch. Entire section + divider hidden for `داوری` and `جهانگیری`. | None. |
| 5 | `src/utils/xlsxExport.ts:120, 218` | Pass | Cells are formula-neutralized and stripped of invalid XML characters; sheet names are sanitized. `contentWorkflow.ts` was not read again (35 checks cover it). | None. |

- Grep counts over `src/`: 0 `مدیر پروژه`, 0 `console.log`, 0 `.slice(0, 10)`, 0 real `TODO`/`FIXME`. The 15 hits
  are the `ListTodo` icon.
- `package.json` scripts: `build` = `tsc --noEmit && tsc --noEmit -p tsconfig.node.json && vite build`, `lint` =
  `oxlint`. They match section 3. There is no `npm test`: the suites run only through `run-all.ps1`.
- Git: a local repository (no remote), `Checkpoint: Batches 1-4 complete + handoff`, followed by `8b5d3d8` (`Batch 5A: Automated 4-stage sales relay`).
