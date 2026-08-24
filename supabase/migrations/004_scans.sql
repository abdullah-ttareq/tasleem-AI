-- ============================================================
-- 004 — Scan results
-- Phase 4/5. See docs/database-schema.md §4.
--
-- Scanning itself runs in the browser (ADR-0002). These tables hold
-- the facts it produces — never the archive, never the file tree.
-- ============================================================

do $$ begin
  create type public.fact_source as enum ('parsed', 'inferred');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.scan_status as enum ('running', 'done', 'failed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.question_kind as enum ('interview', 'escalation');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.question_status as enum ('pending', 'answered', 'dismissed');
exception when duplicate_object then null; end $$;

-- ── Scans ───────────────────────────────────────────────────

create table if not exists public.scans (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects(id) on delete cascade,
  status        public.scan_status not null default 'running',

  -- Fingerprint of the scan input. Re-uploading the same archive reuses
  -- the stored AI analysis instead of paying for it twice.
  content_hash  text,

  archive_name  text,
  archive_bytes bigint,
  files_scanned int not null default 0,
  files_skipped int not null default 0,
  languages     text[] not null default '{}',

  -- Scan-level facts that are summaries, not lists: deployment signals
  -- and documentation coverage. Stored as one document because they are
  -- always read together and never queried individually.
  facts         jsonb not null default '{}'::jsonb,

  ai_status     text not null default 'none'
                  check (ai_status in ('none', 'ok', 'failed', 'rate_limited')),
  ai_error      text,

  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  error_message text,
  triggered_by  uuid references public.profiles(id),
  created_at    timestamptz not null default now()
);

create index if not exists scans_project_idx
  on public.scans (project_id, created_at desc);
create index if not exists scans_hash_idx on public.scans (project_id, content_hash);

-- ── Facts ───────────────────────────────────────────────────

create table if not exists public.detected_services (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects(id) on delete cascade,
  scan_id       uuid not null references public.scans(id)    on delete cascade,
  service_key   text not null,
  name          text not null,
  category      text not null default 'other' check (category in
                  ('database','payments','email','ai','hosting','auth','analytics','other')),
  evidence_path text,
  evidence_line int,
  evidence_snippet text,
  source        public.fact_source not null default 'parsed',

  -- Generated text, both locales. Written only through assertLocalized().
  summary_i18n  jsonb check (
    summary_i18n is null or (summary_i18n ? 'ar' and summary_i18n ? 'en')
  ),

  created_at    timestamptz not null default now(),
  unique (scan_id, service_key)
);

create index if not exists detected_services_project_idx
  on public.detected_services (project_id);

-- ⚠ There is no value column here and none will be added. ADR-0001.
create table if not exists public.env_vars (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects(id) on delete cascade,
  scan_id       uuid not null references public.scans(id)    on delete cascade,
  name          text not null,
  is_sensitive  boolean not null default true,
  is_public     boolean not null default false,
  found_in_path text,
  found_in_line int,
  created_at    timestamptz not null default now(),
  unique (scan_id, name),

  -- A bare identifier cannot smuggle "KEY=sk-live-..." through.
  constraint name_is_identifier_only
    check (name ~ '^[A-Za-z_][A-Za-z0-9_]*$' and length(name) <= 128)
);

comment on table public.env_vars is
  'Environment variable NAMES and locations only. Storing any secret value is forbidden — ADR-0001.';

create index if not exists env_vars_project_idx on public.env_vars (project_id);

create table if not exists public.api_routes (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  scan_id     uuid not null references public.scans(id)    on delete cascade,
  method      text not null default 'GET',
  path        text not null,
  auth_mode   text,
  file_path   text,
  source      public.fact_source not null default 'parsed',
  created_at  timestamptz not null default now(),
  unique (scan_id, method, path)
);

create index if not exists api_routes_project_idx on public.api_routes (project_id);

-- ── Open questions ──────────────────────────────────────────
-- Serves both the post-scan interview and assistant escalations.

create table if not exists public.open_questions (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects(id) on delete cascade,
  kind          public.question_kind not null,
  question_key  text,
  question_i18n jsonb not null check (question_i18n ? 'ar' and question_i18n ? 'en'),
  why_i18n      jsonb check (why_i18n is null or (why_i18n ? 'ar' and why_i18n ? 'en')),
  segment_key   text,
  asked_by      uuid references public.profiles(id),
  status        public.question_status not null default 'pending',
  answer        text,
  answered_by   uuid references public.profiles(id),
  answered_at   timestamptz,
  indexed_at    timestamptz,
  created_at    timestamptz not null default now(),

  constraint answer_is_attributed check (
    status <> 'answered' or
    (answer is not null and answered_by is not null and answered_at is not null)
  ),

  -- A plain constraint, not a partial index: ON CONFLICT through
  -- PostgREST cannot supply an index predicate. Rows with a null
  -- question_key (escalations) never conflict with each other.
  constraint open_questions_key_unique unique (project_id, question_key)
);

create index if not exists open_questions_project_idx
  on public.open_questions (project_id, status);
-- ── AI usage, for per-user daily limits ─────────────────────

create table if not exists public.ai_usage (
  id         bigserial primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('analysis', 'question')),
  used_on    date not null default (now() at time zone 'utc')::date,
  used_count int  not null default 0,
  unique (user_id, kind, used_on)
);

-- Atomically claim one unit of quota. Returns false when exhausted, so
-- the caller never has to read-then-write and race with itself.
create or replace function public.claim_ai_quota(p_kind text, p_limit int)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  current_count int;
begin
  if uid is null then return false; end if;

  insert into public.ai_usage (user_id, kind, used_count)
  values (uid, p_kind, 1)
  on conflict (user_id, kind, used_on) do update
    set used_count = ai_usage.used_count + 1
  returning ai_usage.used_count into current_count;

  if current_count > p_limit then
    update public.ai_usage set used_count = used_count - 1
     where user_id = uid and kind = p_kind
       and used_on = (now() at time zone 'utc')::date;
    return false;
  end if;

  return true;
end;
$$;

create or replace function public.ai_quota_used(p_kind text)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select used_count from public.ai_usage
      where user_id = auth.uid() and kind = p_kind
        and used_on = (now() at time zone 'utc')::date),
    0
  );
$$;

-- ── Row level security ──────────────────────────────────────

alter table public.scans             enable row level security;
alter table public.detected_services enable row level security;
alter table public.env_vars          enable row level security;
alter table public.api_routes        enable row level security;
alter table public.open_questions    enable row level security;
alter table public.ai_usage          enable row level security;

-- Helper: does the caller own this project through their organization?
create or replace function public.owns_project(target_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.projects p
    where p.id = target_project and public.is_org_member(p.organization_id)
  );
$$;

drop policy if exists scans_rw on public.scans;
create policy scans_rw on public.scans
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

drop policy if exists scans_read_tech on public.scans;
create policy scans_read_tech on public.scans
  for select using (
    public.is_project_member(project_id, array['technician']::public.project_role[])
  );

drop policy if exists detected_services_rw on public.detected_services;
create policy detected_services_rw on public.detected_services
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

-- Clients see services too: they are the "what you received" list.
drop policy if exists detected_services_read_member on public.detected_services;
create policy detected_services_read_member on public.detected_services
  for select using (
    public.is_project_member(
      project_id, array['client','technician']::public.project_role[]
    )
  );

drop policy if exists env_vars_rw on public.env_vars;
create policy env_vars_rw on public.env_vars
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

-- Technicians only. The client portal must not see this table at all.
drop policy if exists env_vars_read_tech on public.env_vars;
create policy env_vars_read_tech on public.env_vars
  for select using (
    public.is_project_member(project_id, array['technician']::public.project_role[])
  );

drop policy if exists api_routes_rw on public.api_routes;
create policy api_routes_rw on public.api_routes
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

drop policy if exists api_routes_read_tech on public.api_routes;
create policy api_routes_read_tech on public.api_routes
  for select using (
    public.is_project_member(project_id, array['technician']::public.project_role[])
  );

drop policy if exists open_questions_rw on public.open_questions;
create policy open_questions_rw on public.open_questions
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

drop policy if exists open_questions_read_member on public.open_questions;
create policy open_questions_read_member on public.open_questions
  for select using (
    public.is_project_member(
      project_id, array['client','technician']::public.project_role[]
    )
  );

drop policy if exists open_questions_escalate on public.open_questions;
create policy open_questions_escalate on public.open_questions
  for insert with check (
    kind = 'escalation'
    and asked_by = auth.uid()
    and public.is_project_member(
      project_id, array['client','technician']::public.project_role[]
    )
  );

drop policy if exists ai_usage_read_own on public.ai_usage;
create policy ai_usage_read_own on public.ai_usage
  for select using (user_id = auth.uid());
