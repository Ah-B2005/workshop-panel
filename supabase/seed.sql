-- =============================================================================
-- 3D Print Workshop Operations Panel — Optional Idempotent Seed SQL
-- =============================================================================
-- Run AFTER `supabase/schema.sql`.
-- Strictly idempotent (`ON CONFLICT DO NOTHING`) and guarded so existing real
-- user data is NEVER overwritten.
-- =============================================================================

-- Default settings singletons (contract retainer rate = 10,500,000 Toman)
insert into public.app_settings (id, version, monthly_reels_min, monthly_reels_max)
values (1, 6, 4, 6)
on conflict (id) do nothing;

insert into public.finance_settings (id, retainer_schedule, updated_by)
values (
  1,
  '[{"effectiveFrom":"1400-01","amount":10500000}]'::jsonb,
  'beik'
)
on conflict (id) do nothing;

insert into public.site_settings (id, site_health, updated_by)
values (
  1,
  jsonb_build_object(
    'siteUrl', 'https://example.com',
    'domainRenewalDate', to_char(current_date + 24, 'YYYY-MM-DD'),
    'hostRenewalDate', to_char(current_date + 140, 'YYYY-MM-DD'),
    'lastBackupDate', to_char(current_date - 9, 'YYYY-MM-DD'),
    'updatedAt', now(),
    'updatedBy', 'beik'
  ),
  'beik'
)
on conflict (id) do nothing;

-- Seed workspace records ONLY when the core tables are empty.
do $$
begin
  -- Always ensure the contract summary wiki note exists if wiki is empty
  if not exists (select 1 from public.wiki_articles limit 1) then
    insert into public.wiki_articles (
      id, category, title, body, links, is_pinned, visibility, created_by, activity_log
    ) values (
      'wiki-contract-1',
      'contract',
      'خلاصه تعهدات قرارداد',
      E'مرجع سریع تعهدات دو طرف؛ درصدها همان عددهایی است که «فروش و مالی» با آن‌ها حساب می‌کند.\n\n- حق‌الزحمه ثابت ماهانه: برای هر ماه شمسی، به نرخ جاری قرارداد که در «فروش و مالی» ثبت است؛ هر ماه جداگانه تسویه می‌شود.\n- پورسانت فروش پرینت غیرفلزی (FDM، رزین و ...): ۱۰٪ مبلغ کل سفارش.\n- پورسانت فروش پرینت فلز: ۶٪ مبلغ کل سفارش.\n- محتوا: ۴ تا ۶ ریلز در ماه، به‌علاوه پست‌های بله و تلگرام و استوری‌های اینستاگرام.\n- فروش شرکتی: پیگیری شرکت‌هایی که جلسه چهارشنبه تایید می‌کند و کپی کارت ارجاع برای هر سفارش، به‌عنوان سند پورسانت.\n- پشتیبانی و نگهداری سایت پس از راه‌اندازی: رسیدگی به درخواست‌ها و اصلاحات کارفرما، و پیگیری تمدید دامنه، هاست و بکاپ.\n\nاطلاعات ورود پیج‌ها، هاست و دامنه نزد کارفرما می‌ماند و هرگز در پنل ثبت نمی‌شود.',
      '[]'::jsonb,
      true,
      'beik_only',
      'beik',
      jsonb_build_array(jsonb_build_object('id', 'wiki-contract-1-log-1', 'actorId', 'beik', 'action', 'created', 'timestamp', now()))
    ) on conflict (id) do nothing;
  end if;

  -- Default live website project container (required by پشتیبانی سایت)
  if not exists (select 1 from public.website_projects limit 1) then
    insert into public.website_projects (
      id, title, status, launched_at, pages, deliverables, created_by, activity_log
    ) values (
      'website-1',
      'سایت کارگاه پرینت سه‌بعدی',
      'active',
      to_char(current_date - 75, 'YYYY-MM-DD'),
      '[]'::jsonb,
      '[]'::jsonb,
      'beik',
      jsonb_build_array(jsonb_build_object('id', 'website-1-log-1', 'actorId', 'beik', 'action', 'created', 'timestamp', now()))
    ) on conflict (id) do nothing;
  end if;

  -- Default empty shooting day so the shooting-day tab is ready immediately
  if not exists (select 1 from public.shooting_days limit 1) then
    insert into public.shooting_days (
      id, title, date, attendee_ids, content_ids, checklist, ad_hoc_shots, is_completed, note, created_by, activity_log
    ) values (
      'shoot-1',
      'روز آفیش کارگاه',
      to_char(current_date + 4, 'YYYY-MM-DD'),
      '["beik","davari","jahangiri"]'::jsonb,
      '[]'::jsonb,
      jsonb_build_array(
        jsonb_build_object('id', 'chk-1', 'title', 'تایید قطعات پرینت‌شده قبل از ضبط', 'isDone', false),
        jsonb_build_object('id', 'chk-2', 'title', 'بررسی نور، صدا و شارژ دوربین', 'isDone', false),
        jsonb_build_object('id', 'chk-3', 'title', 'ضبط پلان‌های B-roll کارگاه', 'isDone', false)
      ),
      '[]'::jsonb,
      false,
      '',
      'beik',
      jsonb_build_array(jsonb_build_object('id', 'shoot-1-log-1', 'actorId', 'beik', 'action', 'created', 'timestamp', now()))
    ) on conflict (id) do nothing;
  end if;

  -- Minimal starter sample task if tasks table is empty
  if not exists (select 1 from public.tasks limit 1) then
    insert into public.tasks (
      id, title, area, assignee_id, due_date, weight, is_done, created_by, activity_log
    ) values (
      'task-seed-1',
      'هماهنگی موضوعات هفته در جلسه چهارشنبه',
      'general',
      'beik',
      to_char(current_date + 2, 'YYYY-MM-DD'),
      1,
      false,
      'beik',
      jsonb_build_array(jsonb_build_object('id', 'task-seed-1-log-1', 'actorId', 'beik', 'action', 'created', 'timestamp', now()))
    ) on conflict (id) do nothing;
  end if;
end;
$$;
