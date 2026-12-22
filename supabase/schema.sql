-- =============================================================================
-- 3D Print Workshop Operations Panel — Supabase Schema, Strict RLS & Realtime
-- =============================================================================
-- Idempotent: safe to re-run in Supabase SQL Editor.
-- Security invariants:
--   1. RLS ENABLED on EVERY table with ZERO `USING (true)` policies.
--   2. ZERO access for `anon` role on any table or helper.
--   3. Toman / financial isolation: `jahangiri` CANNOT SELECT any Toman amount,
--      retainer rate, commission entry, or others' expenses even via direct REST.
--   4. Website Support isolation: `davari` CANNOT SELECT or mutate website
--      projects, site tickets, site settings, or `website`-area tasks.
--   5. Manager-only & private Wiki: `beik_only` / `contract` notes and private
--      manager settings are readable/writable ONLY when `current_member_key() = 'beik'`.
--   6. Soft-deleted records older than 14 days are auto-purged via `purge_expired_trash()`.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Core Team Profiles & Helper Functions (preserves existing objects safely)
-- -----------------------------------------------------------------------------

create table if not exists public.team_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  member_key text not null unique check (member_key in ('beik', 'davari', 'jahangiri')),
  display_name text not null,
  created_at timestamptz not null default now()
);

-- Keep existing helper signature if already created; ensure safe search_path.
create or replace function public.current_member_key()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select tp.member_key
  from public.team_profiles tp
  where tp.user_id = auth.uid()
  limit 1;
$$;

revoke all on function public.current_member_key() from public, anon;
grant execute on function public.current_member_key() to authenticated;

alter table public.team_profiles enable row level security;
revoke all on public.team_profiles from anon;
grant select on public.team_profiles to authenticated;

drop policy if exists team_profiles_select_members on public.team_profiles;
create policy team_profiles_select_members
  on public.team_profiles
  for select
  to authenticated
  using (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

-- Helper: effective Wiki visibility with hard category floors (mirrors src/utils/wikiAccess.ts)
create or replace function public.effective_wiki_visibility(p_category text, p_visibility text)
returns text
language sql
immutable
as $$
  select case
    when p_category = 'contract' then 'beik_only'
    when p_category = 'call_script' then
      case when p_visibility = 'beik_only' then 'beik_only' else 'sales_team' end
    when p_category = 'site_docs' then
      case when p_visibility = 'beik_only' then 'beik_only' else 'site_social_team' end
    when p_visibility in ('all', 'sales_team', 'site_social_team', 'beik_only') then p_visibility
    else 'all'
  end;
$$;

-- Helper: generic updated_at stamper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Shared Settings (split into 3 singleton tables for zero data leaks)
-- -----------------------------------------------------------------------------

create table if not exists public.app_settings (
  id smallint primary key default 1 check (id = 1),
  version integer not null default 6,
  seeded_at timestamptz not null default now(),
  monthly_reels_min integer not null default 4 check (monthly_reels_min > 0),
  monthly_reels_max integer not null default 6 check (monthly_reels_max >= monthly_reels_min),
  channel_growth_baseline jsonb,
  channel_growth_snapshots jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Financial settings: retainer rate schedule (Toman) — hidden from `jahangiri`
create table if not exists public.finance_settings (
  id smallint primary key default 1 check (id = 1),
  retainer_schedule jsonb not null default '[{"effectiveFrom":"1400-01","amount":10500000}]'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text check (updated_by in ('beik', 'davari', 'jahangiri'))
);

-- Site support health settings — hidden from `davari`
create table if not exists public.site_settings (
  id smallint primary key default 1 check (id = 1),
  site_health jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text check (updated_by in ('beik', 'davari', 'jahangiri'))
);

-- Manager-only private settings / audit records — ONLY `beik`
create table if not exists public.manager_private_state (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  note text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null default 'beik' check (updated_by = 'beik')
);

create or replace function public.guard_app_settings_update()
returns trigger
language plpgsql
as $$
declare
  mk text := public.current_member_key();
begin
  if mk = 'jahangiri' then
    if new.monthly_reels_min is distinct from old.monthly_reels_min
      or new.monthly_reels_max is distinct from old.monthly_reels_max
      or new.channel_growth_baseline is distinct from old.channel_growth_baseline
      or new.version is distinct from old.version
      or new.seeded_at is distinct from old.seeded_at
    then
      raise exception 'Only beik can modify reels targets or growth baseline.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_app_settings_update on public.app_settings;
create trigger trg_guard_app_settings_update
  before update on public.app_settings
  for each row execute function public.guard_app_settings_update();

-- Ensure singleton rows exist without overwriting existing values
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
insert into public.finance_settings (id) values (1) on conflict (id) do nothing;
insert into public.site_settings (id) values (1) on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 3. Tasks (`WeeklyTask`) — `website` area hidden from `davari`
-- -----------------------------------------------------------------------------

create table if not exists public.tasks (
  id text primary key,
  title text not null,
  description text,
  area text not null check (area in ('content', 'sales', 'website', 'general')),
  assignee_id text not null check (assignee_id in ('beik', 'davari', 'jahangiri')),
  due_date text not null,
  weight smallint not null default 1 check (weight in (1, 2, 3)),
  is_done boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb,
  constraint tasks_website_not_davari check (area <> 'website' or assignee_id in ('beik', 'jahangiri'))
);

create index if not exists idx_tasks_due_date on public.tasks (due_date);
create index if not exists idx_tasks_assignee on public.tasks (assignee_id);
create index if not exists idx_tasks_deleted_at on public.tasks (deleted_at) where deleted_at is not null;

-- -----------------------------------------------------------------------------
-- 4. Content Hub (`ContentItem`, `ShootingDay`, `MonthlyAnalytics`)
-- -----------------------------------------------------------------------------

create table if not exists public.content (
  id text primary key,
  track text not null check (track in ('reels', 'text')),
  stage text not null,
  title text not null,
  platforms jsonb not null default '["instagram"]'::jsonb,
  assignee_id text not null check (assignee_id in ('beik', 'davari', 'jahangiri')),
  stage_deadline text,
  stage_entered_at timestamptz not null default now(),
  publish_date text,
  published_at text,
  cover_status text not null default 'not_needed' check (cover_status in ('not_needed', 'ordered', 'delivered')),
  revision_count integer not null default 0 check (revision_count >= 0),
  weight smallint not null default 2 check (weight in (1, 2, 3)),
  note text not null default '',
  reference_link text,
  publish_links jsonb,
  is_reserve_content boolean default false,
  post_metrics jsonb,
  -- Reels fields
  script text,
  caption text,
  raw_file_url text,
  final_file_url text,
  pre_print_note text,
  shooting_day_id text,
  editor_id text check (editor_id is null or editor_id in ('davari', 'jahangiri')),
  revision_notes text,
  shot_recorded boolean,
  shoot_assignee_id text check (shoot_assignee_id is null or shoot_assignee_id in ('beik', 'davari', 'jahangiri')),
  shoot_date text,
  edit_deadline text,
  raw_file_handed_off_manually boolean,
  -- Text / light-track fields
  body text,
  -- BaseEntity
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_content_stage on public.content (stage);
create index if not exists idx_content_deleted_at on public.content (deleted_at) where deleted_at is not null;

-- Guard: when `jahangiri` updates a published card he does NOT own, allow post_metrics + updated_at + activity_log only.
create or replace function public.guard_content_update()
returns trigger
language plpgsql
as $$
declare
  mk text := public.current_member_key();
begin
  if mk = 'jahangiri' and old.assignee_id <> 'jahangiri' then
    if old.stage <> 'published'
      or new.title is distinct from old.title
      or new.stage is distinct from old.stage
      or new.assignee_id is distinct from old.assignee_id
      or new.platforms is distinct from old.platforms
      or new.publish_links is distinct from old.publish_links
      or new.deleted_at is distinct from old.deleted_at
      or new.publish_date is distinct from old.publish_date
      or new.published_at is distinct from old.published_at
      or new.script is distinct from old.script
      or new.caption is distinct from old.caption
      or new.body is distinct from old.body
      or new.note is distinct from old.note
    then
      raise exception 'Only the card owner or beik can edit non-metrics fields.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_content_update on public.content;
create trigger trg_guard_content_update
  before update on public.content
  for each row execute function public.guard_content_update();

create table if not exists public.shooting_days (
  id text primary key,
  title text not null,
  date text,
  attendee_ids jsonb not null default '[]'::jsonb,
  content_ids jsonb not null default '[]'::jsonb,
  checklist jsonb not null default '[]'::jsonb,
  ad_hoc_shots jsonb not null default '[]'::jsonb,
  is_completed boolean not null default false,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_shooting_days_deleted_at on public.shooting_days (deleted_at) where deleted_at is not null;

create table if not exists public.monthly_analytics (
  id text primary key,
  month_start text not null,
  platform text not null check (platform in ('instagram', 'bale', 'telegram')),
  views integer not null default 0 check (views >= 0),
  followers integer not null default 0 check (followers >= 0),
  reach integer not null default 0 check (reach >= 0),
  interactions integer not null default 0 check (interactions >= 0),
  inquiries integer not null default 0 check (inquiries >= 0),
  top_content_id text,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_monthly_analytics_deleted_at on public.monthly_analytics (deleted_at) where deleted_at is not null;

-- -----------------------------------------------------------------------------
-- 5. Sales & Finance (STRICT TOMAN SPLIT)
--    `public.leads` holds ZERO Toman columns so `jahangiri` can safely read
--    allowed company/referral metadata without EVER receiving any money figure.
--    `public.lead_financials` holds ALL Toman amounts, commission %, settlement.
-- -----------------------------------------------------------------------------

create table if not exists public.leads (
  id text primary key,
  track text not null check (track in ('b2b', 'b2c')),
  stage text not null,
  source text not null check (source in ('instagram', 'telegram', 'bale', 'website', 'corporate_call')),
  contact_name text not null default '',
  phone text not null default '',
  request text not null default '',
  assignee_id text not null check (assignee_id in ('beik', 'davari', 'jahangiri')),
  stage_entered_at timestamptz not null default now(),
  follow_up_date text,
  rejection_reason text,
  rejection_category text,
  referred_at timestamptz,
  reorder_reminder_date text,
  reorder_dismissed boolean not null default false,
  print_category text not null default 'standard' check (print_category in ('standard', 'metal')),
  delivery_date text,
  note text not null default '',
  -- B2B fields
  company_name text,
  industry text,
  suggested_by text check (suggested_by is null or suggested_by in ('beik', 'davari', 'jahangiri')),
  -- B2C fields
  is_urgent boolean,
  -- Batch 3 optional fields
  submitted_by text check (submitted_by is null or submitted_by in ('beik', 'davari', 'jahangiri')),
  lost_reason text,
  lost_note text,
  lost_at text,
  lost_from_stage text,
  confirmed_at text,
  -- Batch 5A relay fields
  contact_owner_id text check (contact_owner_id is null or contact_owner_id in ('beik', 'davari')),
  workshop_summary text,
  quote_note text,
  missing_info_note text,
  re_quote_count integer check (re_quote_count is null or re_quote_count >= 0),
  re_quote_reason text,
  has_workshop_history boolean default false,
  referral_card_sent boolean default false,
  -- BaseEntity
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_leads_stage on public.leads (stage);
create index if not exists idx_leads_deleted_at on public.leads (deleted_at) where deleted_at is not null;

-- STRICTLY financial columns (NO SELECT/INSERT/UPDATE/DELETE for `jahangiri`)
create table if not exists public.lead_financials (
  lead_id text primary key references public.leads(id) on delete cascade,
  estimated_value bigint check (estimated_value is null or estimated_value >= 0),
  commission_percent numeric(5, 2) not null default 10 check (commission_percent >= 0 and commission_percent <= 100),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'deposit', 'settled')),
  paid_amount bigint not null default 0 check (paid_amount >= 0),
  settlement_month text,
  client_settled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text check (updated_by in ('beik', 'davari', 'jahangiri'))
);

create or replace function public.guard_lead_financials_update()
returns trigger
language plpgsql
as $$
declare
  mk text := public.current_member_key();
begin
  if mk <> 'beik' then
    if new.client_settled is distinct from old.client_settled then
      raise exception 'Only beik can modify employer settlement status.';
    end if;
    if old.client_settled = true and (
      new.estimated_value is distinct from old.estimated_value
      or new.commission_percent is distinct from old.commission_percent
      or new.settlement_month is distinct from old.settlement_month
    ) then
      raise exception 'Settled orders are locked; only beik can modify them.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_lead_financials_update on public.lead_financials;
create trigger trg_guard_lead_financials_update
  before update on public.lead_financials
  for each row execute function public.guard_lead_financials_update();

create or replace function public.guard_leads_update()
returns trigger
language plpgsql
as $$
declare
  mk text := public.current_member_key();
  is_settled boolean := false;
begin
  if mk = 'davari' then
    if new.contact_owner_id is distinct from old.contact_owner_id then
      raise exception 'Only beik can reassign contactOwnerId.';
    end if;
    select coalesce(lf.client_settled, false) into is_settled
    from public.lead_financials lf
    where lf.lead_id = old.id;
    if is_settled and (
      new.stage is distinct from old.stage
      or new.print_category is distinct from old.print_category
      or new.confirmed_at is distinct from old.confirmed_at
      or new.deleted_at is distinct from old.deleted_at
    ) then
      raise exception 'Settled orders are locked; only beik can change stage, print type, date, or deletion.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_leads_update on public.leads;
create trigger trg_guard_leads_update
  before update on public.leads
  for each row execute function public.guard_leads_update();

-- Ledger entries (revenue + expenses). `jahangiri` sees/edits ONLY his own expenses.
create table if not exists public.ledger_entries (
  id text primary key,
  entry_type text not null check (entry_type in ('revenue', 'expense')),
  title text not null,
  amount bigint not null check (amount >= 0),
  date text not null,
  settlement_id text,
  note text not null default '',
  -- Expense fields
  category text,
  paid_by text,
  -- Legacy Revenue fields
  kind text,
  payment_stage text,
  lead_id text,
  order_value bigint,
  commission_percent numeric(5, 2),
  -- BaseEntity
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_ledger_entries_date on public.ledger_entries (date);
create index if not exists idx_ledger_entries_deleted_at on public.ledger_entries (deleted_at) where deleted_at is not null;

-- Fixed retainers (monthly fee settlement status). Hidden from `jahangiri`.
create table if not exists public.fixed_retainers (
  id text primary key,
  month text not null,
  amount bigint not null check (amount >= 0),
  is_settled boolean not null default false,
  settled_at timestamptz,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_fixed_retainers_month on public.fixed_retainers (month);
create index if not exists idx_fixed_retainers_deleted_at on public.fixed_retainers (deleted_at) where deleted_at is not null;

-- Legacy settlement cycles. Hidden from `jahangiri`.
create table if not exists public.settlements (
  id text primary key,
  period_start text not null,
  period_end text not null,
  status text not null check (status in ('open', 'sent_to_client', 'settled')),
  settled_at timestamptz,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_settlements_deleted_at on public.settlements (deleted_at) where deleted_at is not null;

-- -----------------------------------------------------------------------------
-- 6. Website Support (ZERO access for `davari`; zero Toman in UI)
-- -----------------------------------------------------------------------------

create table if not exists public.website_projects (
  id text primary key,
  title text not null,
  status text not null default 'active' check (status in ('active', 'archived')),
  archived_at timestamptz,
  launched_at text,
  pages jsonb not null default '[]'::jsonb,
  deliverables jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_website_projects_deleted_at on public.website_projects (deleted_at) where deleted_at is not null;

create table if not exists public.site_tickets (
  id text primary key,
  project_id text not null references public.website_projects(id) on delete cascade,
  title text not null,
  description text not null default '',
  assignee_id text not null check (assignee_id in ('beik', 'davari', 'jahangiri')),
  requested_at text not null,
  due_date text,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  is_out_of_contract boolean not null default false,
  extra_cost bigint,
  stage text not null default 'requested' check (stage in ('requested', 'in_progress', 'client_review', 'done')),
  category text check (category is null or category in ('content', 'design', 'bug', 'feature', 'technical')),
  priority text check (priority is null or priority in ('urgent', 'normal')),
  request_source text check (request_source is null or request_source in ('client_request', 'team_proposal')),
  changed_page_url text,
  is_global_change boolean default false,
  sent_to_client_at timestamptz,
  completed_at timestamptz,
  revision_count integer default 0 check (revision_count is null or revision_count >= 0),
  revision_history jsonb default '[]'::jsonb,
  execution_notes text,
  created_by text not null default 'beik' check (created_by in ('beik', 'davari', 'jahangiri')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_site_tickets_project on public.site_tickets (project_id);
create index if not exists idx_site_tickets_deleted_at on public.site_tickets (deleted_at) where deleted_at is not null;

create or replace function public.guard_site_ticket_update()
returns trigger
language plpgsql
as $$
declare
  mk text := public.current_member_key();
  is_own_stage1 boolean := (
    old.request_source = 'team_proposal'
    and old.created_by = 'jahangiri'
    and old.stage = 'requested'
  );
begin
  if mk = 'jahangiri' then
    -- Cannot approve stage 3 -> done or reopen done -> in_progress
    if old.stage in ('client_review', 'done') or new.stage = 'done' then
      raise exception 'Only beik can review, approve, or reopen site tickets.';
    end if;
    if new.sent_to_client_at is distinct from old.sent_to_client_at
      or new.completed_at is distinct from old.completed_at
    then
      raise exception 'Only beik can mark tickets sent to client or completed.';
    end if;
    -- On someone else's ticket or past stage 1, specs stay locked.
    if not is_own_stage1 and (
      new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.category is distinct from old.category
      or new.priority is distinct from old.priority
      or new.due_date is distinct from old.due_date
      or new.request_source is distinct from old.request_source
      or new.deleted_at is distinct from old.deleted_at
    ) then
      raise exception 'Specs of this ticket can only be edited by beik.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_site_ticket_update on public.site_tickets;
create trigger trg_guard_site_ticket_update
  before update on public.site_tickets
  for each row execute function public.guard_site_ticket_update();

-- -----------------------------------------------------------------------------
-- 7. Wednesday Meetings, Legacy Phase Zero, and Wiki Articles
-- -----------------------------------------------------------------------------

create table if not exists public.wednesday_meetings (
  id text primary key,
  date text not null,
  is_held boolean not null default false,
  attendee_ids jsonb not null default '[]'::jsonb,
  notes text not null default '',
  approved_companies jsonb not null default '[]'::jsonb,
  rejected_companies jsonb not null default '[]'::jsonb,
  created_task_ids jsonb not null default '[]'::jsonb,
  scheduled_date text,
  scheduled_time text,
  location text,
  agenda_checks jsonb,
  custom_agenda_items jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_wednesday_meetings_date on public.wednesday_meetings (date);
create index if not exists idx_wednesday_meetings_deleted_at on public.wednesday_meetings (deleted_at) where deleted_at is not null;

create or replace function public.guard_wednesday_meetings_update()
returns trigger
language plpgsql
as $$
declare
  mk text := public.current_member_key();
begin
  if mk <> 'beik' then
    if new.scheduled_date is distinct from old.scheduled_date
      or new.scheduled_time is distinct from old.scheduled_time
      or new.location is distinct from old.location
      or new.notes is distinct from old.notes
      or new.agenda_checks is distinct from old.agenda_checks
      or new.custom_agenda_items is distinct from old.custom_agenda_items
      or new.is_held is distinct from old.is_held
      or new.deleted_at is distinct from old.deleted_at
    then
      raise exception 'Only beik can modify meeting schedule, notes, or checklist.';
    end if;
    if mk = 'jahangiri' then
      raise exception 'Only beik or davari can record company triage decisions in meetings.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_wednesday_meetings_update on public.wednesday_meetings;
create trigger trg_guard_wednesday_meetings_update
  before update on public.wednesday_meetings
  for each row execute function public.guard_wednesday_meetings_update();

create table if not exists public.phase_zero_items (
  id text primary key,
  title text not null,
  "group" text not null check ("group" in ('workshop', 'content', 'sales', 'website')),
  "order" integer not null default 0,
  assignee_id text not null check (assignee_id in ('beik', 'davari', 'jahangiri')),
  due_date text,
  note text not null default '',
  is_done boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_phase_zero_deleted_at on public.phase_zero_items (deleted_at) where deleted_at is not null;

create table if not exists public.wiki_articles (
  id text primary key,
  category text not null check (category in ('faq', 'call_script', 'links', 'contract', 'brand_guide', 'site_docs')),
  title text not null,
  body text not null default '',
  links jsonb not null default '[]'::jsonb,
  is_pinned boolean not null default false,
  visibility text not null default 'all' check (visibility in ('all', 'sales_team', 'site_social_team', 'beik_only')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null check (created_by in ('beik', 'davari', 'jahangiri')),
  deleted_at timestamptz,
  activity_log jsonb not null default '[]'::jsonb
);

create index if not exists idx_wiki_articles_category on public.wiki_articles (category);
create index if not exists idx_wiki_articles_deleted_at on public.wiki_articles (deleted_at) where deleted_at is not null;

-- Attach generic updated_at triggers
drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at before update on public.tasks for each row execute function public.set_updated_at();

drop trigger if exists trg_shooting_days_updated_at on public.shooting_days;
create trigger trg_shooting_days_updated_at before update on public.shooting_days for each row execute function public.set_updated_at();

drop trigger if exists trg_monthly_analytics_updated_at on public.monthly_analytics;
create trigger trg_monthly_analytics_updated_at before update on public.monthly_analytics for each row execute function public.set_updated_at();

drop trigger if exists trg_ledger_entries_updated_at on public.ledger_entries;
create trigger trg_ledger_entries_updated_at before update on public.ledger_entries for each row execute function public.set_updated_at();

drop trigger if exists trg_fixed_retainers_updated_at on public.fixed_retainers;
create trigger trg_fixed_retainers_updated_at before update on public.fixed_retainers for each row execute function public.set_updated_at();

drop trigger if exists trg_settlements_updated_at on public.settlements;
create trigger trg_settlements_updated_at before update on public.settlements for each row execute function public.set_updated_at();

drop trigger if exists trg_website_projects_updated_at on public.website_projects;
create trigger trg_website_projects_updated_at before update on public.website_projects for each row execute function public.set_updated_at();

drop trigger if exists trg_phase_zero_updated_at on public.phase_zero_items;
create trigger trg_phase_zero_updated_at before update on public.phase_zero_items for each row execute function public.set_updated_at();

drop trigger if exists trg_wiki_articles_updated_at on public.wiki_articles;
create trigger trg_wiki_articles_updated_at before update on public.wiki_articles for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 8. Row-Level Security (ENABLED on EVERY table; ZERO `USING (true)`)
-- -----------------------------------------------------------------------------

alter table public.app_settings enable row level security;
alter table public.finance_settings enable row level security;
alter table public.site_settings enable row level security;
alter table public.manager_private_state enable row level security;
alter table public.tasks enable row level security;
alter table public.content enable row level security;
alter table public.shooting_days enable row level security;
alter table public.monthly_analytics enable row level security;
alter table public.leads enable row level security;
alter table public.lead_financials enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.fixed_retainers enable row level security;
alter table public.settlements enable row level security;
alter table public.website_projects enable row level security;
alter table public.site_tickets enable row level security;
alter table public.wednesday_meetings enable row level security;
alter table public.phase_zero_items enable row level security;
alter table public.wiki_articles enable row level security;

-- Revoke everything from anon explicitly
revoke all on public.app_settings from anon;
revoke all on public.finance_settings from anon;
revoke all on public.site_settings from anon;
revoke all on public.manager_private_state from anon;
revoke all on public.tasks from anon;
revoke all on public.content from anon;
revoke all on public.shooting_days from anon;
revoke all on public.monthly_analytics from anon;
revoke all on public.leads from anon;
revoke all on public.lead_financials from anon;
revoke all on public.ledger_entries from anon;
revoke all on public.fixed_retainers from anon;
revoke all on public.settlements from anon;
revoke all on public.website_projects from anon;
revoke all on public.site_tickets from anon;
revoke all on public.wednesday_meetings from anon;
revoke all on public.phase_zero_items from anon;
revoke all on public.wiki_articles from anon;

grant select, insert, update, delete on
  public.app_settings,
  public.finance_settings,
  public.site_settings,
  public.manager_private_state,
  public.tasks,
  public.content,
  public.shooting_days,
  public.monthly_analytics,
  public.leads,
  public.lead_financials,
  public.ledger_entries,
  public.fixed_retainers,
  public.settlements,
  public.website_projects,
  public.site_tickets,
  public.wednesday_meetings,
  public.phase_zero_items,
  public.wiki_articles
to authenticated;

-- --- app_settings ---
drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select to authenticated
  using (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists app_settings_insert on public.app_settings;
create policy app_settings_insert on public.app_settings
  for insert to authenticated
  with check (public.current_member_key() = 'beik');

drop policy if exists app_settings_update on public.app_settings;
create policy app_settings_update on public.app_settings
  for update to authenticated
  using (public.current_member_key() in ('beik', 'jahangiri'))
  with check (public.current_member_key() in ('beik', 'jahangiri'));

-- --- finance_settings (ZERO access for jahangiri) ---
drop policy if exists finance_settings_select on public.finance_settings;
create policy finance_settings_select on public.finance_settings
  for select to authenticated
  using (public.current_member_key() in ('beik', 'davari'));

drop policy if exists finance_settings_insert on public.finance_settings;
create policy finance_settings_insert on public.finance_settings
  for insert to authenticated
  with check (public.current_member_key() = 'beik');

drop policy if exists finance_settings_update on public.finance_settings;
create policy finance_settings_update on public.finance_settings
  for update to authenticated
  using (public.current_member_key() = 'beik')
  with check (public.current_member_key() = 'beik');

-- --- site_settings (ZERO access for davari) ---
drop policy if exists site_settings_select on public.site_settings;
create policy site_settings_select on public.site_settings
  for select to authenticated
  using (public.current_member_key() in ('beik', 'jahangiri'));

drop policy if exists site_settings_insert on public.site_settings;
create policy site_settings_insert on public.site_settings
  for insert to authenticated
  with check (public.current_member_key() in ('beik', 'jahangiri'));

drop policy if exists site_settings_update on public.site_settings;
create policy site_settings_update on public.site_settings
  for update to authenticated
  using (public.current_member_key() in ('beik', 'jahangiri'))
  with check (public.current_member_key() in ('beik', 'jahangiri'));

-- --- manager_private_state (ONLY beik) ---
drop policy if exists manager_private_all on public.manager_private_state;
create policy manager_private_all on public.manager_private_state
  for all to authenticated
  using (public.current_member_key() = 'beik')
  with check (public.current_member_key() = 'beik');

-- --- tasks (davari NEVER sees/mutates area = 'website') ---
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    public.current_member_key() in ('beik', 'jahangiri')
    or (public.current_member_key() = 'davari' and area <> 'website')
  );

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    public.current_member_key() = 'beik'
    or (public.current_member_key() = 'jahangiri' and (area <> 'website' or assignee_id in ('beik', 'jahangiri')))
    or (public.current_member_key() = 'davari' and area <> 'website')
  );

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using (
    public.current_member_key() = 'beik'
    or (public.current_member_key() = 'davari' and area <> 'website' and assignee_id = 'davari')
    or (public.current_member_key() = 'jahangiri' and assignee_id = 'jahangiri')
  )
  with check (
    public.current_member_key() = 'beik'
    or (public.current_member_key() = 'davari' and area <> 'website')
    or (public.current_member_key() = 'jahangiri' and (area <> 'website' or assignee_id in ('beik', 'jahangiri')))
  );

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using (
    deleted_at is not null
    and (
      public.current_member_key() = 'beik'
      or (public.current_member_key() = 'davari' and area <> 'website' and assignee_id = 'davari')
      or (public.current_member_key() = 'jahangiri' and assignee_id = 'jahangiri')
    )
  );

-- --- content ---
drop policy if exists content_select on public.content;
create policy content_select on public.content
  for select to authenticated
  using (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists content_insert on public.content;
create policy content_insert on public.content
  for insert to authenticated
  with check (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists content_update on public.content;
create policy content_update on public.content
  for update to authenticated
  using (
    public.current_member_key() = 'beik'
    or assignee_id = public.current_member_key()
    or (stage = 'idea' and created_by = public.current_member_key())
    or (public.current_member_key() = 'jahangiri' and stage = 'published')
  )
  with check (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists content_delete on public.content;
create policy content_delete on public.content
  for delete to authenticated
  using (
    deleted_at is not null
    and (
      public.current_member_key() = 'beik'
      or assignee_id = public.current_member_key()
      or (stage = 'idea' and created_by = public.current_member_key())
    )
  );

-- --- shooting_days (shared) ---
drop policy if exists shooting_days_select on public.shooting_days;
create policy shooting_days_select on public.shooting_days
  for select to authenticated
  using (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists shooting_days_insert on public.shooting_days;
create policy shooting_days_insert on public.shooting_days
  for insert to authenticated
  with check (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists shooting_days_update on public.shooting_days;
create policy shooting_days_update on public.shooting_days
  for update to authenticated
  using (public.current_member_key() in ('beik', 'davari', 'jahangiri'))
  with check (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists shooting_days_delete on public.shooting_days;
create policy shooting_days_delete on public.shooting_days
  for delete to authenticated
  using (
    deleted_at is not null
    and (public.current_member_key() = 'beik' or created_by = public.current_member_key())
  );

-- --- monthly_analytics (shared) ---
drop policy if exists monthly_analytics_select on public.monthly_analytics;
create policy monthly_analytics_select on public.monthly_analytics
  for select to authenticated
  using (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists monthly_analytics_insert on public.monthly_analytics;
create policy monthly_analytics_insert on public.monthly_analytics
  for insert to authenticated
  with check (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists monthly_analytics_update on public.monthly_analytics;
create policy monthly_analytics_update on public.monthly_analytics
  for update to authenticated
  using (public.current_member_key() in ('beik', 'davari', 'jahangiri'))
  with check (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists monthly_analytics_delete on public.monthly_analytics;
create policy monthly_analytics_delete on public.monthly_analytics
  for delete to authenticated
  using (
    deleted_at is not null
    and (public.current_member_key() = 'beik' or created_by = public.current_member_key())
  );

-- --- leads (non-financial metadata ONLY) ---
drop policy if exists leads_select on public.leads;
create policy leads_select on public.leads
  for select to authenticated
  using (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists leads_insert on public.leads;
create policy leads_insert on public.leads
  for insert to authenticated
  with check (
    public.current_member_key() = 'beik'
    or (
      public.current_member_key() = 'davari'
      and (
        (track = 'b2b' and stage = 'wednesday_review' and suggested_by = 'davari')
        or assignee_id in ('beik', 'davari')
      )
    )
    or (
      public.current_member_key() = 'jahangiri'
      and (
        (track = 'b2b' and stage = 'wednesday_review' and suggested_by = 'jahangiri')
        or (track = 'b2c' and stage = 'call_queue' and submitted_by = 'jahangiri' and assignee_id = 'davari')
      )
    )
  );

drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads
  for update to authenticated
  using (
    public.current_member_key() = 'beik'
    or (
      public.current_member_key() = 'davari'
      and (stage = 'wednesday_review' or assignee_id = 'davari')
    )
    or (
      public.current_member_key() = 'jahangiri'
      and track = 'b2b' and stage = 'wednesday_review' and suggested_by = 'jahangiri'
    )
  )
  with check (
    public.current_member_key() = 'beik'
    or public.current_member_key() = 'davari'
    or (
      public.current_member_key() = 'jahangiri'
      and track = 'b2b' and stage = 'wednesday_review' and suggested_by = 'jahangiri'
    )
  );

drop policy if exists leads_delete on public.leads;
create policy leads_delete on public.leads
  for delete to authenticated
  using (
    deleted_at is not null
    and (
      public.current_member_key() = 'beik'
      or (
        public.current_member_key() = 'davari'
        and assignee_id = 'davari'
        and not exists (
          select 1 from public.lead_financials lf
          where lf.lead_id = leads.id and lf.client_settled = true
        )
      )
      or (
        public.current_member_key() = 'jahangiri'
        and track = 'b2b' and stage = 'wednesday_review' and suggested_by = 'jahangiri'
      )
    )
  );

-- --- lead_financials (ZERO access for jahangiri) ---
drop policy if exists lead_financials_select on public.lead_financials;
create policy lead_financials_select on public.lead_financials
  for select to authenticated
  using (public.current_member_key() in ('beik', 'davari'));

drop policy if exists lead_financials_insert on public.lead_financials;
create policy lead_financials_insert on public.lead_financials
  for insert to authenticated
  with check (
    public.current_member_key() = 'beik'
    or (public.current_member_key() = 'davari' and client_settled = false)
  );

drop policy if exists lead_financials_update on public.lead_financials;
create policy lead_financials_update on public.lead_financials
  for update to authenticated
  using (
    public.current_member_key() = 'beik'
    or (public.current_member_key() = 'davari' and client_settled = false)
  )
  with check (
    public.current_member_key() = 'beik'
    or (public.current_member_key() = 'davari' and client_settled = false)
  );

drop policy if exists lead_financials_delete on public.lead_financials;
create policy lead_financials_delete on public.lead_financials
  for delete to authenticated
  using (public.current_member_key() = 'beik');

-- --- ledger_entries (jahangiri sees/edits ONLY his own expenses) ---
drop policy if exists ledger_entries_select on public.ledger_entries;
create policy ledger_entries_select on public.ledger_entries
  for select to authenticated
  using (
    public.current_member_key() in ('beik', 'davari')
    or (
      public.current_member_key() = 'jahangiri'
      and entry_type = 'expense'
      and (created_by = 'jahangiri' or paid_by = 'jahangiri')
    )
  );

drop policy if exists ledger_entries_insert on public.ledger_entries;
create policy ledger_entries_insert on public.ledger_entries
  for insert to authenticated
  with check (
    public.current_member_key() = 'beik'
    or (
      public.current_member_key() = 'davari'
      and entry_type = 'expense'
      and paid_by in ('davari', 'team_fund')
      and created_by = 'davari'
    )
    or (
      public.current_member_key() = 'jahangiri'
      and entry_type = 'expense'
      and paid_by = 'jahangiri'
      and created_by = 'jahangiri'
    )
  );

drop policy if exists ledger_entries_update on public.ledger_entries;
create policy ledger_entries_update on public.ledger_entries
  for update to authenticated
  using (
    public.current_member_key() = 'beik'
    or (
      public.current_member_key() = 'davari'
      and entry_type = 'expense'
      and (created_by = 'davari' or paid_by = 'davari')
    )
    or (
      public.current_member_key() = 'jahangiri'
      and entry_type = 'expense'
      and (created_by = 'jahangiri' or paid_by = 'jahangiri')
    )
  )
  with check (
    public.current_member_key() = 'beik'
    or (
      public.current_member_key() = 'davari'
      and entry_type = 'expense'
      and paid_by in ('davari', 'team_fund')
    )
    or (
      public.current_member_key() = 'jahangiri'
      and entry_type = 'expense'
      and paid_by = 'jahangiri'
    )
  );

drop policy if exists ledger_entries_delete on public.ledger_entries;
create policy ledger_entries_delete on public.ledger_entries
  for delete to authenticated
  using (
    deleted_at is not null
    and (
      public.current_member_key() = 'beik'
      or (
        public.current_member_key() = 'davari'
        and entry_type = 'expense'
        and (created_by = 'davari' or paid_by = 'davari')
      )
      or (
        public.current_member_key() = 'jahangiri'
        and entry_type = 'expense'
        and (created_by = 'jahangiri' or paid_by = 'jahangiri')
      )
    )
  );

-- --- fixed_retainers (ZERO access for jahangiri; writes beik only) ---
drop policy if exists fixed_retainers_select on public.fixed_retainers;
create policy fixed_retainers_select on public.fixed_retainers
  for select to authenticated
  using (public.current_member_key() in ('beik', 'davari'));

drop policy if exists fixed_retainers_insert on public.fixed_retainers;
create policy fixed_retainers_insert on public.fixed_retainers
  for insert to authenticated
  with check (public.current_member_key() = 'beik');

drop policy if exists fixed_retainers_update on public.fixed_retainers;
create policy fixed_retainers_update on public.fixed_retainers
  for update to authenticated
  using (public.current_member_key() = 'beik')
  with check (public.current_member_key() = 'beik');

drop policy if exists fixed_retainers_delete on public.fixed_retainers;
create policy fixed_retainers_delete on public.fixed_retainers
  for delete to authenticated
  using (deleted_at is not null and public.current_member_key() = 'beik');

-- --- settlements (ZERO access for jahangiri; writes beik only) ---
drop policy if exists settlements_select on public.settlements;
create policy settlements_select on public.settlements
  for select to authenticated
  using (public.current_member_key() in ('beik', 'davari'));

drop policy if exists settlements_insert on public.settlements;
create policy settlements_insert on public.settlements
  for insert to authenticated
  with check (public.current_member_key() = 'beik');

drop policy if exists settlements_update on public.settlements;
create policy settlements_update on public.settlements
  for update to authenticated
  using (public.current_member_key() = 'beik')
  with check (public.current_member_key() = 'beik');

drop policy if exists settlements_delete on public.settlements;
create policy settlements_delete on public.settlements
  for delete to authenticated
  using (deleted_at is not null and public.current_member_key() = 'beik');

-- --- website_projects (ZERO access for davari) ---
drop policy if exists website_projects_select on public.website_projects;
create policy website_projects_select on public.website_projects
  for select to authenticated
  using (public.current_member_key() in ('beik', 'jahangiri'));

drop policy if exists website_projects_insert on public.website_projects;
create policy website_projects_insert on public.website_projects
  for insert to authenticated
  with check (public.current_member_key() = 'beik');

drop policy if exists website_projects_update on public.website_projects;
create policy website_projects_update on public.website_projects
  for update to authenticated
  using (public.current_member_key() in ('beik', 'jahangiri'))
  with check (public.current_member_key() in ('beik', 'jahangiri'));

drop policy if exists website_projects_delete on public.website_projects;
create policy website_projects_delete on public.website_projects
  for delete to authenticated
  using (deleted_at is not null and public.current_member_key() = 'beik');

-- --- site_tickets (ZERO access for davari) ---
drop policy if exists site_tickets_select on public.site_tickets;
create policy site_tickets_select on public.site_tickets
  for select to authenticated
  using (public.current_member_key() in ('beik', 'jahangiri'));

drop policy if exists site_tickets_insert on public.site_tickets;
create policy site_tickets_insert on public.site_tickets
  for insert to authenticated
  with check (
    public.current_member_key() = 'beik'
    or (
      public.current_member_key() = 'jahangiri'
      and request_source = 'team_proposal'
      and created_by = 'jahangiri'
      and stage = 'requested'
    )
  );

drop policy if exists site_tickets_update on public.site_tickets;
create policy site_tickets_update on public.site_tickets
  for update to authenticated
  using (
    public.current_member_key() = 'beik'
    or (public.current_member_key() = 'jahangiri' and stage in ('requested', 'in_progress'))
  )
  with check (
    public.current_member_key() = 'beik'
    or (public.current_member_key() = 'jahangiri' and stage in ('requested', 'in_progress', 'client_review'))
  );

drop policy if exists site_tickets_delete on public.site_tickets;
create policy site_tickets_delete on public.site_tickets
  for delete to authenticated
  using (deleted_at is not null and public.current_member_key() = 'beik');

-- --- wednesday_meetings ---
drop policy if exists wednesday_meetings_select on public.wednesday_meetings;
create policy wednesday_meetings_select on public.wednesday_meetings
  for select to authenticated
  using (public.current_member_key() in ('beik', 'davari', 'jahangiri'));

drop policy if exists wednesday_meetings_insert on public.wednesday_meetings;
create policy wednesday_meetings_insert on public.wednesday_meetings
  for insert to authenticated
  with check (public.current_member_key() in ('beik', 'davari'));

drop policy if exists wednesday_meetings_update on public.wednesday_meetings;
create policy wednesday_meetings_update on public.wednesday_meetings
  for update to authenticated
  using (public.current_member_key() in ('beik', 'davari'))
  with check (public.current_member_key() in ('beik', 'davari'));

drop policy if exists wednesday_meetings_delete on public.wednesday_meetings;
create policy wednesday_meetings_delete on public.wednesday_meetings
  for delete to authenticated
  using (deleted_at is not null and public.current_member_key() = 'beik');

-- --- phase_zero_items (legacy backup compatibility; website group hidden from davari) ---
drop policy if exists phase_zero_select on public.phase_zero_items;
create policy phase_zero_select on public.phase_zero_items
  for select to authenticated
  using (
    public.current_member_key() in ('beik', 'jahangiri')
    or (public.current_member_key() = 'davari' and "group" <> 'website')
  );

drop policy if exists phase_zero_insert on public.phase_zero_items;
create policy phase_zero_insert on public.phase_zero_items
  for insert to authenticated
  with check (
    public.current_member_key() in ('beik', 'jahangiri')
    or (public.current_member_key() = 'davari' and "group" <> 'website')
  );

drop policy if exists phase_zero_update on public.phase_zero_items;
create policy phase_zero_update on public.phase_zero_items
  for update to authenticated
  using (
    public.current_member_key() = 'beik'
    or (public.current_member_key() = 'davari' and "group" <> 'website' and assignee_id = 'davari')
    or (public.current_member_key() = 'jahangiri' and assignee_id = 'jahangiri')
  )
  with check (
    public.current_member_key() = 'beik'
    or (public.current_member_key() = 'davari' and "group" <> 'website')
    or (public.current_member_key() = 'jahangiri')
  );

drop policy if exists phase_zero_delete on public.phase_zero_items;
create policy phase_zero_delete on public.phase_zero_items
  for delete to authenticated
  using (deleted_at is not null and public.current_member_key() = 'beik');

-- --- wiki_articles (strict visibility + category hard-floors) ---
drop policy if exists wiki_articles_select on public.wiki_articles;
create policy wiki_articles_select on public.wiki_articles
  for select to authenticated
  using (
    public.current_member_key() = 'beik'
    or (
      public.current_member_key() = 'davari'
      and public.effective_wiki_visibility(category, visibility) in ('all', 'sales_team')
    )
    or (
      public.current_member_key() = 'jahangiri'
      and public.effective_wiki_visibility(category, visibility) in ('all', 'site_social_team')
    )
  );

drop policy if exists wiki_articles_insert on public.wiki_articles;
create policy wiki_articles_insert on public.wiki_articles
  for insert to authenticated
  with check (
    public.current_member_key() = 'beik'
    or (
      public.current_member_key() = 'davari'
      and is_pinned = false
      and created_by = 'davari'
      and category in ('faq', 'brand_guide', 'links', 'call_script')
      and public.effective_wiki_visibility(category, visibility) in ('all', 'sales_team')
    )
    or (
      public.current_member_key() = 'jahangiri'
      and is_pinned = false
      and created_by = 'jahangiri'
      and category in ('faq', 'brand_guide', 'links', 'site_docs')
      and public.effective_wiki_visibility(category, visibility) in ('all', 'site_social_team')
    )
  );

drop policy if exists wiki_articles_update on public.wiki_articles;
create policy wiki_articles_update on public.wiki_articles
  for update to authenticated
  using (
    public.current_member_key() = 'beik'
    or (
      public.current_member_key() = 'davari'
      and is_pinned = false
      and created_by = 'davari'
      and public.effective_wiki_visibility(category, visibility) in ('all', 'sales_team')
    )
    or (
      public.current_member_key() = 'jahangiri'
      and is_pinned = false
      and created_by = 'jahangiri'
      and public.effective_wiki_visibility(category, visibility) in ('all', 'site_social_team')
    )
  )
  with check (
    public.current_member_key() = 'beik'
    or (
      public.current_member_key() = 'davari'
      and is_pinned = false
      and created_by = 'davari'
      and category in ('faq', 'brand_guide', 'links', 'call_script')
      and public.effective_wiki_visibility(category, visibility) in ('all', 'sales_team')
    )
    or (
      public.current_member_key() = 'jahangiri'
      and is_pinned = false
      and created_by = 'jahangiri'
      and category in ('faq', 'brand_guide', 'links', 'site_docs')
      and public.effective_wiki_visibility(category, visibility) in ('all', 'site_social_team')
    )
  );

drop policy if exists wiki_articles_delete on public.wiki_articles;
create policy wiki_articles_delete on public.wiki_articles
  for delete to authenticated
  using (deleted_at is not null and public.current_member_key() = 'beik');

-- -----------------------------------------------------------------------------
-- 9. Supabase Realtime Publication (idempotent)
-- -----------------------------------------------------------------------------

do $$
declare
  tbl text;
  realtime_tables text[] := array[
    'app_settings',
    'finance_settings',
    'site_settings',
    'tasks',
    'content',
    'shooting_days',
    'monthly_analytics',
    'leads',
    'lead_financials',
    'ledger_entries',
    'fixed_retainers',
    'settlements',
    'website_projects',
    'site_tickets',
    'wednesday_meetings',
    'phase_zero_items',
    'wiki_articles'
  ];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array realtime_tables loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      end if;
    end loop;
  else
    raise notice 'Publication supabase_realtime not found; enable Realtime in Supabase Dashboard if needed.';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. 14-Day Trash Auto-Purge Function + Guarded pg_cron Daily Schedule
-- -----------------------------------------------------------------------------

create or replace function public.purge_expired_trash()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cutoff timestamptz := now() - interval '14 days';
  c_tasks integer := 0;
  c_content integer := 0;
  c_shooting_days integer := 0;
  c_analytics integer := 0;
  c_leads integer := 0;
  c_ledger integer := 0;
  c_retainers integer := 0;
  c_settlements integer := 0;
  c_site_tickets integer := 0;
  c_website_projects integer := 0;
  c_meetings integer := 0;
  c_phase_zero integer := 0;
  c_wiki integer := 0;
begin
  delete from public.tasks where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_tasks = row_count;

  delete from public.content where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_content = row_count;

  delete from public.shooting_days where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_shooting_days = row_count;

  delete from public.monthly_analytics where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_analytics = row_count;

  -- lead_financials cascades on leads delete
  delete from public.leads where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_leads = row_count;

  delete from public.ledger_entries where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_ledger = row_count;

  delete from public.fixed_retainers where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_retainers = row_count;

  delete from public.settlements where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_settlements = row_count;

  delete from public.site_tickets where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_site_tickets = row_count;

  delete from public.website_projects where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_website_projects = row_count;

  delete from public.wednesday_meetings where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_meetings = row_count;

  delete from public.phase_zero_items where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_phase_zero = row_count;

  delete from public.wiki_articles where deleted_at is not null and deleted_at < cutoff;
  get diagnostics c_wiki = row_count;

  return jsonb_build_object(
    'purged_at', now(),
    'cutoff', cutoff,
    'tasks', c_tasks,
    'content', c_content,
    'shooting_days', c_shooting_days,
    'monthly_analytics', c_analytics,
    'leads', c_leads,
    'ledger_entries', c_ledger,
    'fixed_retainers', c_retainers,
    'settlements', c_settlements,
    'site_tickets', c_site_tickets,
    'website_projects', c_website_projects,
    'wednesday_meetings', c_meetings,
    'phase_zero_items', c_phase_zero,
    'wiki_articles', c_wiki
  );
end;
$$;

-- Never allow anon or authenticated clients to trigger global trash purge directly.
revoke all on function public.purge_expired_trash() from public, anon, authenticated;

-- Daily schedule at 02:00 UTC via pg_cron (safely skipped if pg_cron is not enabled yet).
-- To enable pg_cron in Supabase Dashboard:
--   Database -> Extensions -> search "pg_cron" -> Enable, then re-run this block.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'workshop-panel-purge-trash-14d';

    perform cron.schedule(
      'workshop-panel-purge-trash-14d',
      '0 2 * * *',
      'select public.purge_expired_trash();'
    );
  else
    raise notice 'pg_cron is not enabled yet. Enable it under Database -> Extensions and re-run to schedule daily 14-day trash auto-purge.';
  end if;
exception
  when undefined_table or insufficient_privilege then
    raise notice 'Could not schedule pg_cron job automatically. Enable pg_cron in Supabase Dashboard and run cron.schedule manually.';
end;
$$;
