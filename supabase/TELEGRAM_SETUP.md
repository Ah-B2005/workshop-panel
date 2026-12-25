# Telegram Single-Group Bot Setup Checklist

Architecture: **Single Group + Confidential Popup (`show_alert: true`) + Direct Panel Link**.

Zero real tokens, chat IDs, or secrets are stored in this repository.

## 1. Create the Bot & Group
1. Message `@BotFather` in Telegram, run `/newbot`, and save `<TELEGRAM_BOT_TOKEN>`.
2. Create a single private Telegram group with the 3 team members and add the bot.
3. Disable Privacy Mode in `@BotFather` (`/setprivacy` -> `Disable`) or make the bot a group admin so `/whoami` works cleanly in the group.

## 2. Enable Postgres Extensions & Run SQL
1. In **Supabase Dashboard -> Database -> Extensions**, enable:
   - `pg_net`
   - `pg_cron`
2. In **Supabase Dashboard -> SQL Editor**, paste and run `supabase/telegram_bot.sql`.
   - It is idempotent and safe to re-run.
   - It leaves all existing RLS policies in `supabase/schema.sql` untouched and creates zero policies on `telegram_notifications` / `telegram_dispatch_log` (Edge Function admin client only).

## 3. Deploy the Edge Function (`telegram-bot`)
Option A — Supabase CLI:
```bash
supabase functions deploy telegram-bot --use-api --no-verify-jwt
```

Option B — Supabase Dashboard (**Edge Functions -> Deploy a new function -> Via Editor**):
1. Name the function `telegram-bot`.
2. Turn **Verify JWT with legacy secret** OFF (`verify_jwt = false`).
3. Copy and paste the full contents of `supabase/functions/telegram-bot/index.ts` (zero external relative imports).
4. Click **Deploy**.

## 4. Configure Edge Function Secrets
Generate two strong random secrets (e.g., `openssl rand -hex 32`) for `<TELEGRAM_WEBHOOK_SECRET>` and `<BOT_DISPATCH_SECRET>`.

In **Supabase Dashboard -> Edge Functions -> Secrets**, add:
- `TELEGRAM_BOT_TOKEN` = `<TELEGRAM_BOT_TOKEN>`
- `TELEGRAM_WEBHOOK_SECRET` = `<TELEGRAM_WEBHOOK_SECRET>`
- `TELEGRAM_GROUP_CHAT_ID` = `<TELEGRAM_GROUP_CHAT_ID>` (obtain in Step 6 below)
- `BOT_DISPATCH_SECRET` = `<BOT_DISPATCH_SECRET>`
- `PANEL_URL` = `https://ah-b2005.github.io/workshop-panel/` (optional; this is the default)

## 5. Register the Telegram Webhook
Replace placeholders and run:
```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/telegram-bot",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
    "allowed_updates": ["message", "callback_query"]
  }'
```

Verify webhook status:
```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getWebhookInfo"
```

## 6. Link the Group & Team Members (No Third-Party Bots Needed)
1. In your team Telegram group, have each of the 3 members send `/whoami`.
2. Copy each member's numeric `user_id` (and optional `username` without `@`) plus the group's negative `chat_id`.
3. Set `TELEGRAM_GROUP_CHAT_ID` in Edge Function Secrets to that negative `chat_id`.
4. In **Supabase SQL Editor**, run the commented template statements at the bottom of `supabase/telegram_bot.sql`:
   - `vault.create_secret(...)` for `project_url` (`https://<YOUR_PROJECT_REF>.supabase.co`)
   - `vault.create_secret(...)` for `bot_dispatch_secret` (must match `BOT_DISPATCH_SECRET` exactly)
   - `update public.team_profiles set telegram_user_id = ..., telegram_username = ... where member_key = ...` for `'beik'`, `'davari'`, and `'jahangiri'`.

## 7. Quick Smoke Test
- Send `/whoami` in the group -> confirms webhook + secret token + replies with IDs.
- Create a shared task assigned to another member -> posts full details + `🔗 باز کردن در پنل`.
- Create a confidential item (financial entry or `site_tickets` row) -> posts neutral group text + `👁 مشاهده جزئیات` + `🔗 باز کردن در پنل`.
- Click `👁 مشاهده جزئیات` as an authorized member -> shows a concise Persian alert popup (`show_alert: true`, `<= 195` chars).
- Click `👁 مشاهده جزئیات` as an unauthorized member -> shows `"دسترسی این مورد برای اکانت شما فعال نیست."`.
- Open `https://ah-b2005.github.io/workshop-panel/?view=content&id=<CONTENT_ID>` while signed out -> preserves the deep link through login and opens the allowed view/drawer.

## Notes
- Quiet hours (`23:00–08:00 Asia/Tehran`) automatically send non-urgent notifications with `disable_notification: true`.
- Hourly `pg_cron` checks run at minute `:30` UTC (top of every hour in `Asia/Tehran`, UTC+03:30) and handle:
  - `meeting_12h`: 12h before `wednesday_meetings`
  - `shoot_eve` / `shoot_day`: shooting day reminders (`18:00–20:59` evening before, `08:00–09:59` morning of `Asia/Tehran`)
  - `content_24h`: 24h content deadline alerts (`08:00–21:59 Asia/Tehran`)
  - `task_deadline_2d`: 2-day-before task deadline alerts at `09:00 Asia/Tehran` (`05:30 UTC`)
  - `task_deadline_20h`: same-day task deadline alerts at `20:00 Asia/Tehran` (`16:30 UTC`)
  - *(Removed: `morning_digest` and `task_24h`.)*
  - Confidential `website`-area tasks always use neutral group text, `👁 مشاهده جزئیات` popup, and the neutral panel root URL.
- Daily `pg_cron` cleanup purges `telegram_notifications` and `telegram_dispatch_log` rows older than 60 days.
