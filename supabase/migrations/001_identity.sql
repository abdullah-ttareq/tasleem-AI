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
