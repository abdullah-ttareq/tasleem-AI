-- ============================================================
-- 001 — Identity: profiles, organizations, membership
-- Phase 1. See docs/database-schema.md §2.
-- ============================================================

create extension if not exists pgcrypto;

-- ── Tables ──────────────────────────────────────────────────

create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text not null default '',
  locale     text not null default 'ar' check (locale in ('ar', 'en')),
  created_at timestamptz not null default now()
);

create table if not exists public.organizations (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  support_email        text,
  default_support_days int not null default 90 check (default_support_days > 0),
  created_at           timestamptz not null default now()
);

create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id         uuid not null references public.profiles(id)      on delete cascade,
  role            text not null default 'owner' check (role in ('owner', 'member')),
  created_at      timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create index if not exists organization_members_user_idx
  on public.organization_members (user_id);

-- ── Helpers ─────────────────────────────────────────────────
-- security definer so RLS policies can call them without recursing
-- into the very tables they guard.

create or replace function public.is_org_member(org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = org and user_id = auth.uid()
  );
$$;

-- The caller's workspace. One organization per user in Release 1.0.
create or replace function public.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id
  from public.organization_members
  where user_id = auth.uid()
  order by created_at
  limit 1;
$$;

-- ── Provisioning ────────────────────────────────────────────
-- A new auth user gets a profile, a workspace and ownership of it,
-- atomically. Doing this in the app would leave half-built accounts
-- behind whenever the second write failed.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_org_id uuid;
  display_name text;
  workspace_name text;
begin
  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(new.email, '@', 1)
  );

  workspace_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'organization_name'), ''),
    display_name
  );

  insert into public.profiles (id, full_name, locale)
  values (
    new.id,
    display_name,
    coalesce(nullif(new.raw_user_meta_data ->> 'locale', ''), 'ar')
  )
  on conflict (id) do nothing;

  insert into public.organizations (name)
  values (workspace_name)
  returning id into new_org_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (new_org_id, new.id, 'owner');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Row level security ──────────────────────────────────────

alter table public.profiles             enable row level security;
alter table public.organizations        enable row level security;
alter table public.organization_members enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists organizations_select_member on public.organizations;
create policy organizations_select_member on public.organizations
  for select using (public.is_org_member(id));

drop policy if exists organizations_update_owner on public.organizations;
create policy organizations_update_owner on public.organizations
  for update using (public.is_org_member(id)) with check (public.is_org_member(id));

drop policy if exists organization_members_select_self on public.organization_members;
create policy organization_members_select_self on public.organization_members
  for select using (user_id = auth.uid() or public.is_org_member(organization_id));

-- No INSERT/DELETE policies: membership is written by the provisioning
-- trigger and by invite redemption, both security definer. Nothing in
-- the browser may grant itself access.
-- ============================================================
-- 002 — Clients and projects
-- Phase 2. See docs/database-schema.md §3.
-- ============================================================

-- ── Types ───────────────────────────────────────────────────

do $$ begin
  create type public.readiness_status as enum
    ('draft', 'scanning', 'needs_action', 'ready', 'approved');
exception when duplicate_object then null; end $$;

-- ZIP only in Release 1.0. 'github' is deliberately not a value until
-- the integration is real. See docs/architecture.md.
do $$ begin
  create type public.source_type as enum ('zip');
exception when duplicate_object then null; end $$;

-- ── Tables ──────────────────────────────────────────────────

create table if not exists public.clients (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name            text not null check (length(trim(name)) between 1 and 200),
  contact_name    text check (contact_name is null or length(contact_name) <= 200),
  contact_email   text check (contact_email is null or length(contact_email) <= 320),
  created_at      timestamptz not null default now()
);

create index if not exists clients_org_idx on public.clients (organization_id);

create table if not exists public.projects (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete restrict,
  client_id        uuid references public.clients(id) on delete set null,

  -- Authored text: written once by a human, never translated.
  name             text not null check (length(trim(name)) between 1 and 200),
  reference_code   text not null unique,

  source           public.source_type not null default 'zip',
  stack            text[] not null default '{}',

  -- Score and status are separate columns on purpose. ADR-0003.
  readiness_score   smallint not null default 0
                      check (readiness_score between 0 and 100),
  readiness_status  public.readiness_status not null default 'draft',
  rubric_version    text,
  score_computed_at timestamptz,

  support_ends_on  date,
  last_scanned_at  timestamptz,
  created_by       uuid not null references public.profiles(id),
  created_at       timestamptz not null default now(),

  constraint score_has_rubric check (
    score_computed_at is null or rubric_version is not null
  )
);

create index if not exists projects_org_idx
  on public.projects (organization_id, readiness_status);
create index if not exists projects_client_idx on public.projects (client_id);

-- ── Reference code ──────────────────────────────────────────
-- TSL-<year>-<sequence>, matching the reference's TSL-2026-014.

create sequence if not exists public.project_reference_seq;

create or replace function public.next_project_reference()
returns text
language sql
volatile
as $$
  select 'TSL-' || to_char(now(), 'YYYY') || '-'
       || lpad(nextval('public.project_reference_seq')::text, 3, '0');
$$;

-- ── Row level security ──────────────────────────────────────

alter table public.clients  enable row level security;
alter table public.projects enable row level security;

drop policy if exists clients_all_org on public.clients;
create policy clients_all_org on public.clients
  for all
  using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));

-- Sellers reach a project through their organization. Clients and
-- technicians reach it through membership, added in migration 003.
drop policy if exists projects_select_org on public.projects;
create policy projects_select_org on public.projects
  for select using (public.is_org_member(organization_id));

drop policy if exists projects_insert_org on public.projects;
create policy projects_insert_org on public.projects
  for insert with check (
    public.is_org_member(organization_id) and created_by = auth.uid()
  );

drop policy if exists projects_update_org on public.projects;
create policy projects_update_org on public.projects
  for update
  using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));

drop policy if exists projects_delete_org on public.projects;
create policy projects_delete_org on public.projects
  for delete using (public.is_org_member(organization_id));
-- ============================================================
-- 003 — Project membership and invites
-- Phase 3. See docs/database-schema.md §3.
-- ============================================================

do $$ begin
  create type public.project_role as enum ('seller', 'client', 'technician');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.invite_status as enum
    ('not_sent', 'sent', 'opened', 'accepted', 'revoked', 'expired');
exception when duplicate_object then null; end $$;

-- ── Tables ──────────────────────────────────────────────────

create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  role       public.project_role not null,
  invite_id  uuid,
  joined_at  timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (project_id, user_id)
);

create index if not exists project_members_user_idx
  on public.project_members (user_id) where revoked_at is null;

create table if not exists public.invites (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,

  -- The full code is never stored. Only its hash and a display prefix.
  code_hash   text not null unique,
  code_prefix text not null,

  role            public.project_role not null check (role in ('client', 'technician')),
  recipient_name  text,
  recipient_email text,

  status      public.invite_status not null default 'not_sent',
  expires_at  timestamptz not null,
  sent_at     timestamptz,
  opened_at   timestamptz,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles(id),
  revoked_at  timestamptz,
  created_by  uuid not null references public.profiles(id),
  created_at  timestamptz not null default now(),

  constraint accepted_needs_actor check (
    status <> 'accepted' or (accepted_by is not null and accepted_at is not null)
  )
);

create index if not exists invites_project_idx on public.invites (project_id);

-- ── Membership helper ───────────────────────────────────────

create or replace function public.is_project_member(
  target_project uuid,
  allowed public.project_role[]
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.project_members
    where project_id = target_project
      and user_id = auth.uid()
      and revoked_at is null
      and role = any(allowed)
  );
$$;

create or replace function public.can_read_project(target_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.projects p
    where p.id = target_project and public.is_org_member(p.organization_id)
  ) or public.is_project_member(
    target_project,
    array['seller','client','technician']::public.project_role[]
  );
$$;

-- Extend project visibility to invited members.
drop policy if exists projects_select_member on public.projects;
create policy projects_select_member on public.projects
  for select using (
    public.is_project_member(
      id, array['client','technician']::public.project_role[]
    )
  );

-- ── Redemption ──────────────────────────────────────────────
-- One transaction: validate, create membership, consume the invite.
-- Nothing in the browser can write project_members directly.

-- OUT parameter names are prefixed so they cannot collide with column
-- names inside the function body. plpgsql raises on ambiguity, and
-- "project_id" and "role" are both real columns here.
create or replace function public.redeem_invite(p_code_hash text)
returns table (out_project_id uuid, out_role public.project_role, out_outcome text)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  inv public.invites%rowtype;
  uid uuid := auth.uid();
begin
  if uid is null then
    return query select null::uuid, null::public.project_role, 'unauthenticated';
    return;
  end if;

  select * into inv from public.invites where code_hash = p_code_hash;

  if not found then
    return query select null::uuid, null::public.project_role, 'unknown';
    return;
  end if;

  if inv.status = 'revoked' or inv.revoked_at is not null then
    return query select inv.project_id, inv.role, 'revoked';
    return;
  end if;

  if inv.expires_at <= now() then
    return query select inv.project_id, inv.role, 'expired';
    return;
  end if;

  -- Already redeemed: the same person may re-enter, anyone else may not.
  if inv.status = 'accepted' then
    if inv.accepted_by = uid then
      return query select inv.project_id, inv.role, 'already_member';
    else
      return query select null::uuid, null::public.project_role, 'used_by_other';
    end if;
    return;
  end if;

  insert into public.project_members (project_id, user_id, role, invite_id)
  values (inv.project_id, uid, inv.role, inv.id)
  on conflict (project_id, user_id)
    do update set revoked_at = null, role = excluded.role;

  update public.invites
     set status = 'accepted', accepted_at = now(), accepted_by = uid
   where id = inv.id;

  return query select inv.project_id, inv.role, 'accepted';
end;
$$;

-- Marks an invite opened when its details are previewed. Separate from
-- redemption so the seller can see that a link was followed but not taken.
create or replace function public.mark_invite_opened(p_code_hash text)
returns void
language sql
volatile
security definer
set search_path = public
as $$
  update public.invites
     set status = 'opened', opened_at = coalesce(opened_at, now())
   where code_hash = p_code_hash
     and status in ('not_sent', 'sent');
$$;

-- ── Row level security ──────────────────────────────────────

alter table public.project_members enable row level security;
alter table public.invites         enable row level security;

drop policy if exists project_members_select on public.project_members;
create policy project_members_select on public.project_members
  for select using (user_id = auth.uid() or public.can_read_project(project_id));

-- Only the owning organization manages invites.
drop policy if exists invites_all_org on public.invites;
create policy invites_all_org on public.invites
  for all
  using (
    exists (
      select 1 from public.projects p
      where p.id = project_id and public.is_org_member(p.organization_id)
    )
  )
  with check (
    exists (
      select 1 from public.projects p
      where p.id = project_id and public.is_org_member(p.organization_id)
    )
  );

-- ── Preview ─────────────────────────────────────────────────
-- Lets a signed-out visitor see what an invite is for before they
-- create an account. Returns the project NAME and role only — never the
-- project id, and nothing that would let them read project data.

create or replace function public.preview_invite(p_code_hash text)
returns table (
  out_project_name text,
  out_role public.project_role,
  out_expires_at timestamptz,
  out_outcome text
)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  inv public.invites%rowtype;
  proj_name text;
begin
  select * into inv from public.invites where code_hash = p_code_hash;

  if not found then
    return query select null::text, null::public.project_role, null::timestamptz, 'unknown';
    return;
  end if;

  select p.name into proj_name from public.projects p where p.id = inv.project_id;

  if inv.status = 'revoked' or inv.revoked_at is not null then
    return query select proj_name, inv.role, inv.expires_at, 'revoked';
    return;
  end if;

  if inv.expires_at <= now() then
    return query select proj_name, inv.role, inv.expires_at, 'expired';
    return;
  end if;

  if inv.status = 'accepted' and inv.accepted_by is distinct from auth.uid() then
    return query select proj_name, inv.role, inv.expires_at, 'used_by_other';
    return;
  end if;

  -- Record that the link was followed, so the seller can see it.
  perform public.mark_invite_opened(p_code_hash);

  return query select proj_name, inv.role, inv.expires_at, 'ok';
end;
$$;

grant execute on function public.preview_invite(text) to anon, authenticated;
grant execute on function public.redeem_invite(text) to authenticated;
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
-- ============================================================
-- 005 — Readiness, ownership ledger, handover checklist
-- Phase 5/6. See docs/database-schema.md §5 and ADR-0003.
-- ============================================================

-- ── Readiness ───────────────────────────────────────────────

create table if not exists public.readiness_segments (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects(id) on delete cascade,
  segment_key    text not null check (segment_key in
                   ('documentation','ownership','subscriptions','run_deploy','backup_restore')),
  score          smallint not null check (score between 0 and 100),
  weight         smallint not null check (weight between 0 and 100),

  -- [{ "code": "no_backup_schedule", "delta": -40 }, ...]
  -- The code is a translation key; the sentence lives in messages/*.json
  -- so it flips with the locale.
  reasons        jsonb not null default '[]'::jsonb,

  rubric_version text not null,
  computed_at    timestamptz not null default now(),
  unique (project_id, segment_key)
);

create index if not exists readiness_segments_project_idx
  on public.readiness_segments (project_id);

-- ── Blockers ────────────────────────────────────────────────
-- A critical blocker stops `ready` regardless of the score.

create table if not exists public.blockers (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  blocker_key text not null,
  text_i18n   jsonb not null check (text_i18n ? 'ar' and text_i18n ? 'en'),
  owner_side  text not null check (owner_side in ('developer', 'client')),
  severity    text not null check (severity in ('critical', 'warn')),
  segment_key text,
  resolved_at timestamptz,
  created_at  timestamptz not null default now(),
  unique (project_id, blocker_key)
);

create index if not exists blockers_project_idx
  on public.blockers (project_id) where resolved_at is null;

-- ── Ownership ledger ────────────────────────────────────────

create table if not exists public.ownership_ledger (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects(id) on delete cascade,
  service_key    text not null,
  name           text not null,
  category       text,
  cost_label     text,
  cost_monthly   numeric(10, 2),
  currency       text not null default 'USD',
  owner_side     text not null default 'developer'
                   check (owner_side in ('developer', 'client')),
  impact_i18n    jsonb check (impact_i18n is null or (impact_i18n ? 'ar' and impact_i18n ? 'en')),
  transferred_at timestamptz,
  transferred_by uuid references public.profiles(id),
  created_at     timestamptz not null default now(),
  unique (project_id, service_key),

  -- The platform records an attestation, so it must record who made it.
  constraint transfer_is_attributed check (
    (transferred_at is null and transferred_by is null) or
    (transferred_at is not null and transferred_by is not null)
  )
);

create index if not exists ownership_ledger_project_idx
  on public.ownership_ledger (project_id);

-- ── Handover checklist ──────────────────────────────────────

create table if not exists public.checklist_items (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  item_key    text not null check (item_key in
                ('docs','cost','accounts','backup','support')),
  sort_order  smallint not null default 0,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  unique (project_id, item_key),

  constraint approval_is_stamped check (
    (approved_at is null and approved_by is null) or
    (approved_at is not null and approved_by is not null)
  )
);

create index if not exists checklist_items_project_idx
  on public.checklist_items (project_id);

-- ── Row level security ──────────────────────────────────────

alter table public.readiness_segments enable row level security;
alter table public.blockers           enable row level security;
alter table public.ownership_ledger   enable row level security;
alter table public.checklist_items    enable row level security;

drop policy if exists readiness_segments_rw on public.readiness_segments;
create policy readiness_segments_rw on public.readiness_segments
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

drop policy if exists readiness_segments_read_member on public.readiness_segments;
create policy readiness_segments_read_member on public.readiness_segments
  for select using (
    public.is_project_member(
      project_id, array['client','technician']::public.project_role[]
    )
  );

drop policy if exists blockers_rw on public.blockers;
create policy blockers_rw on public.blockers
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

drop policy if exists blockers_read_member on public.blockers;
create policy blockers_read_member on public.blockers
  for select using (
    public.is_project_member(
      project_id, array['client','technician']::public.project_role[]
    )
  );

drop policy if exists ownership_ledger_rw on public.ownership_ledger;
create policy ownership_ledger_rw on public.ownership_ledger
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

drop policy if exists ownership_ledger_read_client on public.ownership_ledger;
create policy ownership_ledger_read_client on public.ownership_ledger
  for select using (
    public.is_project_member(project_id, array['client']::public.project_role[])
  );

-- The seller seeds and reads the checklist but is deliberately given no
-- UPDATE policy. RLS policies are permissive — they OR together — so a
-- FOR ALL policy here would hand the seller the approval right through
-- the back door. Approval is the client's alone; the split is the point.
drop policy if exists checklist_items_rw on public.checklist_items;

drop policy if exists checklist_items_read_owner on public.checklist_items;
create policy checklist_items_read_owner on public.checklist_items
  for select using (public.owns_project(project_id));

drop policy if exists checklist_items_insert_owner on public.checklist_items;
create policy checklist_items_insert_owner on public.checklist_items
  for insert with check (public.owns_project(project_id));

drop policy if exists checklist_items_delete_owner on public.checklist_items;
create policy checklist_items_delete_owner on public.checklist_items
  for delete using (public.owns_project(project_id));

drop policy if exists checklist_items_read_client on public.checklist_items;
create policy checklist_items_read_client on public.checklist_items
  for select using (
    public.is_project_member(project_id, array['client']::public.project_role[])
  );

-- Approval belongs to the client alone. A seller UPDATE is refused by
-- the database, not merely hidden in the interface.
drop policy if exists checklist_items_approve_client on public.checklist_items;
create policy checklist_items_approve_client on public.checklist_items
  for update
  using (public.is_project_member(project_id, array['client']::public.project_role[]))
  with check (public.is_project_member(project_id, array['client']::public.project_role[]));
-- ============================================================
-- 006 — Handover documents, knowledge index, assistant
-- Phase 7. See docs/database-schema.md §6.
--
-- Retrieval uses PostgreSQL full-text search for Release 1.0. The
-- column and index below are the seam: swapping in embeddings later
-- means adding a vector column and changing one function, not
-- reshaping the table.
-- ============================================================

do $$ begin
  create type public.doc_status as enum ('draft', 'needs_review', 'approved');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.chunk_kind as enum ('file', 'document', 'answer');
exception when duplicate_object then null; end $$;

-- ── Handover documents ──────────────────────────────────────

create table if not exists public.documents (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  scan_id     uuid references public.scans(id) on delete set null,
  section_key text not null,
  audience    text not null default 'both'
                check (audience in ('client', 'technician', 'both')),
  title_i18n  jsonb not null check (title_i18n ? 'ar' and title_i18n ? 'en'),
  body_i18n   jsonb not null check (body_i18n ? 'ar' and body_i18n ? 'en'),
  status      public.doc_status not null default 'draft',
  sort_order  smallint not null default 0,
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  unique (project_id, section_key)
);

create index if not exists documents_project_idx on public.documents (project_id);

-- ── Knowledge index ─────────────────────────────────────────

create table if not exists public.knowledge_chunks (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  scan_id     uuid references public.scans(id) on delete cascade,
  kind        public.chunk_kind not null,

  document_id uuid references public.documents(id)      on delete cascade,
  question_id uuid references public.open_questions(id) on delete cascade,

  -- Evidence coordinates. An answer without these is not shown.
  path        text,
  line_start  int,
  line_end    int,

  content     text not null check (length(content) <= 8000),
  created_at  timestamptz not null default now(),

  -- 'simple' rather than 'english': the corpus mixes Arabic prose with
  -- source code, and stemming either one damages the other.
  search_vector tsvector generated always as (
    to_tsvector('simple', coalesce(path, '') || ' ' || content)
  ) stored
);

create index if not exists knowledge_chunks_search_idx
  on public.knowledge_chunks using gin (search_vector);
create index if not exists knowledge_chunks_project_idx
  on public.knowledge_chunks (project_id, kind);

-- ── Retrieval ───────────────────────────────────────────────
-- project_id is a parameter AND the RLS policy applies. Isolation is
-- enforced twice, so a bug in one layer is not a leak.

create or replace function public.search_knowledge(
  p_project_id uuid,
  p_query text,
  p_limit int default 6
)
returns table (
  id uuid,
  kind public.chunk_kind,
  path text,
  line_start int,
  line_end int,
  content text,
  rank real
)
language sql
stable
security invoker
set search_path = public
as $$
  select k.id, k.kind, k.path, k.line_start, k.line_end, k.content,
         ts_rank(k.search_vector, websearch_to_tsquery('simple', p_query)) as rank
    from public.knowledge_chunks k
   where k.project_id = p_project_id
     and k.search_vector @@ websearch_to_tsquery('simple', p_query)
   order by rank desc, k.kind
   limit least(greatest(p_limit, 1), 20);
$$;

-- ── Assistant transcript ────────────────────────────────────

create table if not exists public.chat_messages (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  portal      text not null check (portal in ('seller', 'client', 'technician')),
  role        text not null check (role in ('user', 'assistant')),
  content     text not null check (length(content) <= 8000),

  -- [{ path, lineStart, lineEnd, snippet, method }]
  citations   jsonb not null default '[]'::jsonb,
  escalated   boolean not null default false,
  question_id uuid references public.open_questions(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists chat_messages_thread_idx
  on public.chat_messages (project_id, user_id, created_at);

-- ── Row level security ──────────────────────────────────────

alter table public.documents        enable row level security;
alter table public.knowledge_chunks enable row level security;
alter table public.chat_messages    enable row level security;

drop policy if exists documents_rw on public.documents;
create policy documents_rw on public.documents
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

drop policy if exists documents_read_client on public.documents;
create policy documents_read_client on public.documents
  for select using (
    audience in ('client', 'both')
    and public.is_project_member(project_id, array['client']::public.project_role[])
  );

drop policy if exists documents_read_tech on public.documents;
create policy documents_read_tech on public.documents
  for select using (
    public.is_project_member(project_id, array['technician']::public.project_role[])
  );

drop policy if exists knowledge_chunks_rw on public.knowledge_chunks;
create policy knowledge_chunks_rw on public.knowledge_chunks
  for all using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

drop policy if exists knowledge_chunks_read_tech on public.knowledge_chunks;
create policy knowledge_chunks_read_tech on public.knowledge_chunks
  for select using (
    public.is_project_member(project_id, array['technician']::public.project_role[])
  );

-- The client portal never retrieves source code. Business audience,
-- not technical: documents and seller answers only.
drop policy if exists knowledge_chunks_read_client on public.knowledge_chunks;
create policy knowledge_chunks_read_client on public.knowledge_chunks
  for select using (
    kind in ('document', 'answer')
    and public.is_project_member(project_id, array['client']::public.project_role[])
  );

drop policy if exists chat_messages_own on public.chat_messages;
create policy chat_messages_own on public.chat_messages
  for select using (user_id = auth.uid() and public.can_read_project(project_id));

drop policy if exists chat_messages_insert_own on public.chat_messages;
create policy chat_messages_insert_own on public.chat_messages
  for insert with check (user_id = auth.uid() and public.can_read_project(project_id));
