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
