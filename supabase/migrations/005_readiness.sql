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
