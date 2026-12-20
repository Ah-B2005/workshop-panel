# GEMINI.md — always-on rules for this project

Before ANY edit: read `HANDOFF.md`, `CLAUDE.md` and `SPEC.md`. `CLAUDE.md` wins on every conflict.
Before designing Batch 5: read `BATCH5-MAP.md` (exact shapes, helpers to reuse, every file it touches).

## Non-negotiable invariants
- `DB_VERSION = 6`. New fields stay optional; bump it and add a `MIGRATIONS` step only when the user asks.
- Three-role isolation lives ONLY in `src/utils/permissions.ts`: داوری never sees پشتیبانی سایت (and `keepSiteData()`
  guards his restore and clean start); جهانگیری never sees a Toman figure of sales, the retainer or others' expenses;
  zero Toman in پشتیبانی سایت. Every write and undo re-checks the member signed in now against the STORED record.
- Never render role names; `مدیر پروژه` appears nowhere.
- Logical CSS only: no `ml-/mr-/pl-/pr-/left-/right-/text-left/text-right`. No `tracking-*` on Persian text.
- No `alert()` / `confirm()`: toasts and in-app dialogs only.
- Dates: ISO in storage, Jalali only in the UI, local days via `todayISO()` / `toISODate()`; never UTC
  `toISOString().slice(0, 10)`; never `<input type="date">`.
- 100% Persian UI; the only English UI text is the `آنالیز ماهانه` metric names in `ANALYTICS_METRIC_LABELS`.
- No `setState` inside `useEffect`: derive during render.
- Drawers write only the fields changed since opening (stale-draft rule).
- `dist/` chunks are hash-only; the PM monitor leaves zero visible hints and zero names in the build.
- `localStorage` only in `src/services/db.ts` and `src/services/session.ts`. No passwords stored anywhere.
- No Git, Supabase or backend unless asked. Never start a blocking `npm run dev`.

## Verify after every change (all must pass)
- Mandatory final gate after code edits: `powershell -NoProfile -ExecutionPolicy Bypass -File .\tests-suite\verify-all.ps1`
  (runs everything below plus `tests-suite\verify-hygiene.mjs`; must end with `VERIFY PASS`)
- `npx.cmd tsc --noEmit`
- `npm.cmd run lint` (0 errors, no new warnings)
- `npm.cmd run build`
- `powershell -NoProfile -ExecutionPolicy Bypass -File .\tests-suite\run-all.ps1` (all suites in 3 time zones)
