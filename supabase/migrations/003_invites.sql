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
