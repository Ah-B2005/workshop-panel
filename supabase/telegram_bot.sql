-- =============================================================================
-- 3D Print Workshop Operations Panel — Single-Group Telegram Bot Setup
-- Architecture: Single Group + Confidential Popup (show_alert: true) + Deep Link
-- =============================================================================
-- Idempotent: safe to re-run in Supabase SQL Editor.
-- Zero hardcoded tokens, chat IDs, or secrets.
-- Does NOT weaken or alter any existing RLS isolation in supabase/schema.sql.
--
-- Prerequisites (optional, gracefully skipped if not yet enabled):
--   1. Enable extensions: pg_net, pg_cron (Database -> Extensions)
--   2. Deploy Edge Function `telegram-bot` with verify_jwt = false
--   3. Store `project_url` and `bot_dispatch_secret` in Supabase Vault
--      (see commented template SQL at the bottom of this file).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Profile Columns for Telegram Linking (RLS strictly preserved)
-- -----------------------------------------------------------------------------

alter table public.team_profiles
  add column if not exists telegram_user_id bigint;

alter table public.team_profiles
  add column if not exists telegram_username text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'team_profiles_telegram_user_id_key'
      and conrelid = 'public.team_profiles'::regclass
  ) then
    alter table public.team_profiles
      add constraint team_profiles_telegram_user_id_key unique (telegram_user_id);
  end if;
end;
$$;

-- Keep anon completely locked out and prevent authenticated users from editing
-- anyone's Telegram ID (including their own) via client REST.
revoke all on public.team_profiles from anon;
revoke insert, update, delete, truncate on public.team_profiles from authenticated;
grant select on public.team_profiles to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Lookup & Idempotency Tables (RLS enabled, ZERO policies — admin client only)
-- -----------------------------------------------------------------------------

create table if not exists public.telegram_notifications (
  id bigserial primary key,
  entity_type text not null check (entity_type in (
    'tasks',
    'content',
    'site_tickets',
    'leads',
    'lead_financials',
    'fixed_retainers',
    'settlements',
    'ledger_entries',
    'wednesday_meetings'
  )),
  entity_id text not null,
  access_scope text not null check (access_scope in (
    'team',
    'beik_davari',
    'beik_jahangiri',
    'beik_only',
    'jahangiri_own_ledger'
  )),
  recipient_member_key text check (
    recipient_member_key is null
    or recipient_member_key in ('beik', 'davari', 'jahangiri')
  ),
  telegram_message_id bigint,
  created_at timestamptz not null default now()
);

create index if not exists idx_telegram_notifications_entity
  on public.telegram_notifications (entity_type, entity_id);

create index if not exists idx_telegram_notifications_created_at
  on public.telegram_notifications (created_at);

alter table public.telegram_notifications enable row level security;
revoke all on public.telegram_notifications from public, anon, authenticated;
revoke all on sequence public.telegram_notifications_id_seq from public, anon, authenticated;

create table if not exists public.telegram_dispatch_log (
  dedupe_key text primary key,
  sent_at timestamptz not null default now()
);

create index if not exists idx_telegram_dispatch_log_sent_at
  on public.telegram_dispatch_log (sent_at);

alter table public.telegram_dispatch_log enable row level security;
revoke all on public.telegram_dispatch_log from public, anon, authenticated;

-- Idempotently ensure existing databases accept 'leads' in entity_type check constraint.
do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'telegram_notifications_entity_type_check'
      and conrelid = 'public.telegram_notifications'::regclass
  ) then
    alter table public.telegram_notifications
      drop constraint telegram_notifications_entity_type_check;
  end if;
  alter table public.telegram_notifications
    add constraint telegram_notifications_entity_type_check
    check (entity_type in (
      'tasks',
      'content',
      'site_tickets',
      'leads',
      'lead_financials',
      'fixed_retainers',
      'settlements',
      'ledger_entries',
      'wednesday_meetings'
    ));
end;
$$;

-- Explicit service_role grants (RLS bypass alone does not replace SQL GRANTs).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
    grant select, insert, update, delete
      on public.telegram_notifications, public.telegram_dispatch_log
      to service_role;
    grant usage, select
      on sequence public.telegram_notifications_id_seq
      to service_role;
    grant select
      on public.team_profiles,
         public.tasks,
         public.content,
         public.shooting_days,
         public.site_tickets,
         public.leads,
         public.lead_financials,
         public.fixed_retainers,
         public.settlements,
         public.ledger_entries,
         public.wednesday_meetings
      to service_role;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Enable pg_net Safely + Vault-Based Async Dispatcher Helper
-- -----------------------------------------------------------------------------

do $$
begin
  create extension if not exists pg_net with schema extensions;
exception
  when others then
    raise notice 'pg_net extension could not be enabled automatically: %. Enable it under Database -> Extensions if needed.', sqlerrm;
end;
$$;

create or replace function public.invoke_telegram_bot(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions, vault
as $$
declare
  v_project_url text;
  v_dispatch_secret text;
  v_endpoint text;
begin
  if p_payload is null then
    return;
  end if;

  if to_regclass('vault.decrypted_secrets') is null then
    raise notice 'invoke_telegram_bot: vault.decrypted_secrets is unavailable; skipping dispatch.';
    return;
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'net'
      and p.proname = 'http_post'
  ) then
    raise notice 'invoke_telegram_bot: pg_net (net.http_post) is unavailable; skipping dispatch.';
    return;
  end if;

  select nullif(btrim(decrypted_secret), '')
    into v_project_url
  from vault.decrypted_secrets
  where name = 'project_url'
  limit 1;

  select nullif(btrim(decrypted_secret), '')
    into v_dispatch_secret
  from vault.decrypted_secrets
  where name = 'bot_dispatch_secret'
  limit 1;

  if v_project_url is null or v_dispatch_secret is null then
    raise notice 'invoke_telegram_bot: Vault secrets project_url / bot_dispatch_secret not configured yet; skipping dispatch.';
    return;
  end if;

  if v_project_url ilike '%YOUR_%' or v_dispatch_secret ilike '%YOUR_%' then
    raise notice 'invoke_telegram_bot: Vault secrets still hold placeholder values; skipping dispatch.';
    return;
  end if;

  v_endpoint := rtrim(v_project_url, '/') || '/functions/v1/telegram-bot';

  perform net.http_post(
    url := v_endpoint,
    body := p_payload,
    params := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-bot-secret', v_dispatch_secret
    ),
    timeout_milliseconds := 5000
  );
exception
  when others then
    -- Never block or roll back an application write due to notification dispatch issues.
    raise notice 'invoke_telegram_bot skipped due to error: %', sqlerrm;
    return;
end;
$$;

revoke all on function public.invoke_telegram_bot(jsonb) from public, anon, authenticated;

-- Helper: safely read current authenticated member key (null for service/SQL editor calls)
create or replace function public.tg_safe_actor_key()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return public.current_member_key();
exception
  when others then
    return null;
end;
$$;

revoke all on function public.tg_safe_actor_key() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Database Triggers (skip soft-deletes, zero secrets/Toman in payloads)
--    NOTE: Intentionally NO triggers on `manager_private_state` or `wiki_articles`.
-- -----------------------------------------------------------------------------

-- 4.1 tasks (website-area tasks strictly use access_scope = 'beik_jahangiri')
create or replace function public.trg_fn_tg_notify_tasks()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.tg_safe_actor_key();
  v_scope text;
  v_action text;
begin
  -- Skip soft-deletes and edits on already-deleted rows
  if new.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.deleted_at is not null then
    return new;
  end if;

  v_scope := case when new.area = 'website' then 'beik_jahangiri' else 'team' end;

  if tg_op = 'INSERT' then
    if new.is_done = true then
      return new;
    end if;
    -- Do not ping the creator on self-assignment
    if v_actor is not null and v_actor = new.assignee_id then
      return new;
    end if;
    v_action := 'created';
  elsif tg_op = 'UPDATE' then
    if new.assignee_id is distinct from old.assignee_id then
      if v_actor is not null and v_actor = new.assignee_id then
        return new;
      end if;
      v_action := 'reassigned';
    elsif new.is_done is distinct from old.is_done then
      v_action := case when new.is_done then 'completed' else 'reopened' end;
    else
      return new;
    end if;
  end if;

  perform public.invoke_telegram_bot(jsonb_build_object(
    'event', 'db_change',
    'entity_type', 'tasks',
    'entity_id', new.id,
    'action', v_action,
    'access_scope', v_scope,
    'recipient_member_key', new.assignee_id,
    'actor_member_key', v_actor
  ));

  return new;
end;
$$;

drop trigger if exists trg_tg_notify_tasks on public.tasks;
create trigger trg_tg_notify_tasks
  after insert or update on public.tasks
  for each row execute function public.trg_fn_tg_notify_tasks();

-- 4.2 content (INSERT or stage / assignee handoff)
create or replace function public.trg_fn_tg_notify_content()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.tg_safe_actor_key();
  v_action text;
begin
  if new.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if v_actor is not null and v_actor = new.assignee_id and new.stage = 'idea' then
      return new;
    end if;
    v_action := 'created';
  elsif tg_op = 'UPDATE' then
    if new.stage is distinct from old.stage then
      v_action := 'stage_changed';
    elsif new.assignee_id is distinct from old.assignee_id then
      if v_actor is not null and v_actor = new.assignee_id then
        return new;
      end if;
      v_action := 'reassigned';
    else
      return new;
    end if;
  end if;

  perform public.invoke_telegram_bot(jsonb_build_object(
    'event', 'db_change',
    'entity_type', 'content',
    'entity_id', new.id,
    'action', v_action,
    'access_scope', 'team',
    'recipient_member_key', new.assignee_id,
    'actor_member_key', v_actor,
    'old_stage', case when tg_op = 'UPDATE' then old.stage else null end,
    'new_stage', new.stage
  ));

  return new;
end;
$$;

drop trigger if exists trg_tg_notify_content on public.content;
create trigger trg_tg_notify_content
  after insert or update on public.content
  for each row execute function public.trg_fn_tg_notify_content();

-- 4.3 site_tickets (ALWAYS neutral group text; 'beik_only' for manager-decision stage)
create or replace function public.trg_fn_tg_notify_site_tickets()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.tg_safe_actor_key();
  v_scope text;
  v_recipient text;
  v_action text;
begin
  if new.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.stage = 'client_review' then
      v_scope := 'beik_only';
      v_recipient := 'beik';
    else
      v_scope := 'beik_jahangiri';
      v_recipient := case when new.assignee_id in ('beik', 'jahangiri') then new.assignee_id else 'jahangiri' end;
    end if;
    if v_actor is not null and v_actor = v_recipient then
      return new;
    end if;
    v_action := 'created';
  elsif tg_op = 'UPDATE' then
    if new.stage is distinct from old.stage then
      if new.stage = 'client_review' then
        v_scope := 'beik_only';
        v_recipient := 'beik';
        v_action := 'manager_review';
      elsif new.stage = 'done' then
        v_scope := 'beik_jahangiri';
        v_recipient := 'jahangiri';
        v_action := 'approved';
      elsif old.stage = 'client_review' and new.stage = 'in_progress' then
        v_scope := 'beik_jahangiri';
        v_recipient := case when new.assignee_id in ('beik', 'jahangiri') then new.assignee_id else 'jahangiri' end;
        v_action := 'needs_revision';
      else
        v_scope := 'beik_jahangiri';
        v_recipient := case when new.assignee_id in ('beik', 'jahangiri') then new.assignee_id else 'jahangiri' end;
        v_action := 'stage_changed';
      end if;
    elsif new.sent_to_client_at is distinct from old.sent_to_client_at and new.stage = 'client_review' then
      v_scope := 'beik_only';
      v_recipient := 'beik';
      -- Only beik can mark sent_to_client_at; skip self-pings to avoid tagless noise.
      if v_actor is not null and v_actor = v_recipient then
        return new;
      end if;
      v_action := 'sent_to_client';
    else
      return new;
    end if;
  end if;

  perform public.invoke_telegram_bot(jsonb_build_object(
    'event', 'db_change',
    'entity_type', 'site_tickets',
    'entity_id', new.id,
    'action', v_action,
    'access_scope', v_scope,
    'recipient_member_key', v_recipient,
    'actor_member_key', v_actor,
    'old_stage', case when tg_op = 'UPDATE' then old.stage else null end,
    'new_stage', new.stage
  ));

  return new;
end;
$$;

drop trigger if exists trg_tg_notify_site_tickets on public.site_tickets;
create trigger trg_tg_notify_site_tickets
  after insert or update on public.site_tickets
  for each row execute function public.trg_fn_tg_notify_site_tickets();

-- 4.3b leads (confidential sales/call handoffs & jahangiri referrals; zero names/phones/sales terms in group text)
create or replace function public.trg_fn_tg_notify_leads()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.tg_safe_actor_key();
  v_recipient text;
  v_action text;
  v_is_jahangiri_referral boolean := false;
begin
  if new.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_is_jahangiri_referral := (
      v_actor = 'jahangiri'
      or new.submitted_by = 'jahangiri'
      or (new.stage = 'wednesday_review' and new.suggested_by = 'jahangiri')
    );

    if new.stage = 'wednesday_review' then
      -- Only notify beik when jahangiri submits a referral into the inbox.
      if not v_is_jahangiri_referral then
        return new;
      end if;
      v_recipient := 'beik';
      v_action := 'referral_created';
    elsif new.stage = 'call_queue' then
      v_recipient := case when new.assignee_id in ('beik', 'davari') then new.assignee_id else 'davari' end;
      v_action := case when v_is_jahangiri_referral then 'referral_created' else 'assigned' end;
    else
      return new;
    end if;
  elsif tg_op = 'UPDATE' then
    if old.stage = 'wednesday_review' and new.stage = 'call_queue' then
      v_recipient := case when new.assignee_id in ('beik', 'davari') then new.assignee_id else 'davari' end;
      v_action := 'approved';
    elsif new.assignee_id is distinct from old.assignee_id and new.assignee_id in ('beik', 'davari') then
      v_recipient := new.assignee_id;
      v_action := 'assigned';
    elsif new.stage is distinct from old.stage and new.stage in ('call_queue', 'awaiting_workshop', 'pricing', 'won') then
      v_recipient := case when new.assignee_id in ('beik', 'davari') then new.assignee_id else 'beik' end;
      v_action := 'stage_changed';
    else
      return new;
    end if;
  end if;

  -- Skip self-notifications when actor is the recipient.
  if v_actor is not null and v_actor = v_recipient then
    return new;
  end if;

  perform public.invoke_telegram_bot(jsonb_build_object(
    'event', 'db_change',
    'entity_type', 'leads',
    'entity_id', new.id,
    'action', v_action,
    'access_scope', 'beik_davari',
    'recipient_member_key', v_recipient,
    'actor_member_key', v_actor,
    'old_stage', case when tg_op = 'UPDATE' then old.stage else null end,
    'new_stage', new.stage
  ));

  return new;
end;
$$;

drop trigger if exists trg_tg_notify_leads on public.leads;
create trigger trg_tg_notify_leads
  after insert or update on public.leads
  for each row execute function public.trg_fn_tg_notify_leads();

-- 4.4 lead_financials (ZERO Toman in payload or group text; beik_davari only)
create or replace function public.trg_fn_tg_notify_lead_financials()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.tg_safe_actor_key();
  v_recipient text;
  v_action text;
begin
  if tg_op = 'INSERT' then
    if new.estimated_value is null and coalesce(new.paid_amount, 0) = 0 and new.client_settled = false then
      return new;
    end if;
    v_action := 'created';
    v_recipient := case when v_actor = 'beik' then 'davari' else 'beik' end;
  elsif tg_op = 'UPDATE' then
    if new.client_settled is distinct from old.client_settled then
      v_action := case when new.client_settled then 'settled' else 'unsettled' end;
      v_recipient := 'davari';
    elsif new.payment_status is distinct from old.payment_status
      or new.estimated_value is distinct from old.estimated_value
      or new.paid_amount is distinct from old.paid_amount
      or new.commission_percent is distinct from old.commission_percent
    then
      v_action := 'updated';
      v_recipient := case when v_actor = 'beik' then 'davari' else 'beik' end;
    else
      return new;
    end if;
  end if;

  perform public.invoke_telegram_bot(jsonb_build_object(
    'event', 'db_change',
    'entity_type', 'lead_financials',
    'entity_id', new.lead_id,
    'action', v_action,
    'access_scope', 'beik_davari',
    'recipient_member_key', v_recipient,
    'actor_member_key', v_actor
  ));

  return new;
end;
$$;

drop trigger if exists trg_tg_notify_lead_financials on public.lead_financials;
create trigger trg_tg_notify_lead_financials
  after insert or update on public.lead_financials
  for each row execute function public.trg_fn_tg_notify_lead_financials();

-- 4.5 fixed_retainers (ZERO Toman in payload or group text; beik_davari only)
create or replace function public.trg_fn_tg_notify_fixed_retainers()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.tg_safe_actor_key();
  v_action text;
begin
  if new.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'created';
  elsif tg_op = 'UPDATE' then
    if new.is_settled is distinct from old.is_settled then
      v_action := case when new.is_settled then 'settled' else 'unsettled' end;
    elsif new.amount is distinct from old.amount then
      v_action := 'updated';
    else
      return new;
    end if;
  end if;

  perform public.invoke_telegram_bot(jsonb_build_object(
    'event', 'db_change',
    'entity_type', 'fixed_retainers',
    'entity_id', new.id,
    'action', v_action,
    'access_scope', 'beik_davari',
    'recipient_member_key', case when v_actor = 'beik' then 'davari' else 'beik' end,
    'actor_member_key', v_actor
  ));

  return new;
end;
$$;

drop trigger if exists trg_tg_notify_fixed_retainers on public.fixed_retainers;
create trigger trg_tg_notify_fixed_retainers
  after insert or update on public.fixed_retainers
  for each row execute function public.trg_fn_tg_notify_fixed_retainers();

-- 4.6 settlements (ZERO Toman in payload or group text; beik_davari only)
create or replace function public.trg_fn_tg_notify_settlements()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.tg_safe_actor_key();
  v_action text;
begin
  if new.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'created';
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      v_action := 'status_changed';
    else
      return new;
    end if;
  end if;

  perform public.invoke_telegram_bot(jsonb_build_object(
    'event', 'db_change',
    'entity_type', 'settlements',
    'entity_id', new.id,
    'action', v_action,
    'access_scope', 'beik_davari',
    'recipient_member_key', case when v_actor = 'beik' then 'davari' else 'beik' end,
    'actor_member_key', v_actor
  ));

  return new;
end;
$$;

drop trigger if exists trg_tg_notify_settlements on public.settlements;
create trigger trg_tg_notify_settlements
  after insert or update on public.settlements
  for each row execute function public.trg_fn_tg_notify_settlements();

-- 4.7 ledger_entries (strictly mirrors supabase/schema.sql RLS rules)
create or replace function public.trg_fn_tg_notify_ledger_entries()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.tg_safe_actor_key();
  v_scope text;
  v_recipient text;
  v_action text;
begin
  if new.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'created';
  elsif tg_op = 'UPDATE' then
    if new.amount is distinct from old.amount
      or new.entry_type is distinct from old.entry_type
      or new.paid_by is distinct from old.paid_by
    then
      v_action := 'updated';
    else
      return new;
    end if;
  end if;

  -- `jahangiri` may only see his own expenses in Supabase RLS.
  if new.entry_type = 'expense' and (new.created_by = 'jahangiri' or new.paid_by = 'jahangiri') then
    v_scope := 'jahangiri_own_ledger';
    v_recipient := case when v_actor = 'beik' then 'jahangiri' else 'beik' end;
  else
    v_scope := 'beik_davari';
    v_recipient := case when v_actor = 'beik' then 'davari' else 'beik' end;
  end if;

  perform public.invoke_telegram_bot(jsonb_build_object(
    'event', 'db_change',
    'entity_type', 'ledger_entries',
    'entity_id', new.id,
    'action', v_action,
    'access_scope', v_scope,
    'recipient_member_key', v_recipient,
    'actor_member_key', v_actor
  ));

  return new;
end;
$$;

drop trigger if exists trg_tg_notify_ledger_entries on public.ledger_entries;
create trigger trg_tg_notify_ledger_entries
  after insert or update on public.ledger_entries
  for each row execute function public.trg_fn_tg_notify_ledger_entries();

-- 4.8 wednesday_meetings (new meeting / schedule change re-arms 12h reminder)
create or replace function public.trg_fn_tg_notify_wednesday_meetings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := public.tg_safe_actor_key();
  v_action text;
begin
  if new.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.deleted_at is not null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.is_held = true then
      return new;
    end if;
    -- Skip silent skeleton rows auto-created by B2B company triage / session first-write.
    -- Real manual creations (schedule, location, notes, agenda, or tasks) and all reschedules still notify.
    if new.scheduled_date is null
      and new.scheduled_time is null
      and new.location is null
      and coalesce(btrim(new.notes), '') = ''
      and coalesce(
        case when jsonb_typeof(new.created_task_ids) = 'array' then jsonb_array_length(new.created_task_ids) else 0 end,
        0
      ) = 0
      and new.agenda_checks is null
      and new.custom_agenda_items is null
    then
      return new;
    end if;
    v_action := 'created';
  elsif tg_op = 'UPDATE' then
    if new.scheduled_date is distinct from old.scheduled_date
      or new.scheduled_time is distinct from old.scheduled_time
      or new.location is distinct from old.location
      or new.date is distinct from old.date
    then
      -- Clear prior 12h reminder dedupe keys so the rescheduled meeting notifies again
      delete from public.telegram_dispatch_log
      where dedupe_key like 'meeting_12h:' || new.id || ':%';
      v_action := 'rescheduled';
    else
      return new;
    end if;
  end if;

  perform public.invoke_telegram_bot(jsonb_build_object(
    'event', 'db_change',
    'entity_type', 'wednesday_meetings',
    'entity_id', new.id,
    'action', v_action,
    'access_scope', 'team',
    'recipient_member_key', null,
    'actor_member_key', v_actor
  ));

  return new;
end;
$$;

drop trigger if exists trg_tg_notify_wednesday_meetings on public.wednesday_meetings;
create trigger trg_tg_notify_wednesday_meetings
  after insert or update on public.wednesday_meetings
  for each row execute function public.trg_fn_tg_notify_wednesday_meetings();

-- -----------------------------------------------------------------------------
-- 5. Guarded pg_cron Schedules (Asia/Tehran timing evaluated in Edge Function)
-- -----------------------------------------------------------------------------

create or replace function public.cleanup_telegram_bot_logs()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz := now() - interval '60 days';
  v_notif_deleted integer := 0;
  v_log_deleted integer := 0;
begin
  delete from public.telegram_notifications where created_at < v_cutoff;
  get diagnostics v_notif_deleted = row_count;

  delete from public.telegram_dispatch_log where sent_at < v_cutoff;
  get diagnostics v_log_deleted = row_count;

  return jsonb_build_object(
    'cleaned_at', now(),
    'cutoff', v_cutoff,
    'notifications_deleted', v_notif_deleted,
    'dispatch_log_deleted', v_log_deleted
  );
end;
$$;

revoke all on function public.cleanup_telegram_bot_logs() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname in (
      'workshop-panel-telegram-cron-hourly',
      'workshop-panel-telegram-morning-digest',
      'workshop-panel-telegram-cleanup-60d'
    );

    -- Hourly reminder check at minute :30 UTC (= top of every hour in Asia/Tehran, UTC+03:30),
    -- so 16:30 UTC fires exactly at 20:00 Asia/Tehran for same-day task deadline alerts.
    perform cron.schedule(
      'workshop-panel-telegram-cron-hourly',
      '30 * * * *',
      $cron$select public.invoke_telegram_bot('{"event":"cron_check"}'::jsonb);$cron$
    );

    -- Daily cleanup of notification lookup & dedupe records older than 60 days
    perform cron.schedule(
      'workshop-panel-telegram-cleanup-60d',
      '30 2 * * *',
      $cron$select public.cleanup_telegram_bot_logs();$cron$
    );
  else
    raise notice 'pg_cron is not enabled yet. Enable it under Database -> Extensions and re-run this script to schedule hourly Telegram checks and 60-day cleanup.';
  end if;
exception
  when undefined_table or insufficient_privilege then
    raise notice 'Could not schedule pg_cron jobs automatically. Enable pg_cron in Supabase Dashboard and run cron.schedule manually.';
end;
$$;

-- =============================================================================
-- POST-DEPLOYMENT SETUP TEMPLATE (PLACEHOLDERS ONLY — DO NOT COMMIT REAL VALUES)
-- =============================================================================
--
-- 1. Store Vault secrets (run once in Supabase SQL Editor with your real values):
--
-- select vault.create_secret(
--   'https://<YOUR_PROJECT_REF>.supabase.co',
--   'project_url',
--   'Supabase project base URL for Telegram bot dispatch'
-- );
--
-- select vault.create_secret(
--   '<YOUR_LONG_RANDOM_BOT_DISPATCH_SECRET>',
--   'bot_dispatch_secret',
--   'Shared secret matching BOT_DISPATCH_SECRET Edge Function env var'
-- );
--
-- 2. Map the 3 team members' Telegram IDs (obtained via /whoami in your group):
--
-- update public.team_profiles
-- set telegram_user_id = 111111111, telegram_username = 'beik_username_without_at'
-- where member_key = 'beik';
--
-- update public.team_profiles
-- set telegram_user_id = 222222222, telegram_username = 'davari_username_without_at'
-- where member_key = 'davari';
--
-- update public.team_profiles
-- set telegram_user_id = 333333333, telegram_username = 'jahangiri_username_without_at'
-- where member_key = 'jahangiri';
--
-- Note: `telegram_username` may be NULL if a member has no public @username;
-- the bot will automatically mention them via <a href="tg://user?id=ID">Name</a>.
-- =============================================================================
