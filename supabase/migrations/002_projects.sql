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
