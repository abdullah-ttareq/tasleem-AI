# مخطط قاعدة البيانات — Tasleem AI

> PostgreSQL على Supabase · مع `pgvector` لنظام RAG.
> المصطلحات مأخوذة من [`../CONTEXT.md`](../CONTEXT.md). كل المعرّفات إنجليزية.
> هذا **مخطط مقترح للاعتماد**، لم يُنفَّذ بعد. لا توجد ملفات هجرة حتى الآن.

---

## 0. تصنيف الجداول ونظام الهجرات

المخطط كامل هنا **كمرجع**، لكن **لا تُنشأ الجداول كلها في هجرة واحدة**. كل جدول مصنَّف، وكل هجرة تُنشئ ما تحتاجه مرحلتها فقط.

**مسار الديمو الأساسي** الذي يحكم التصنيف:

```
تسجيل الدخول ← إنشاء مشروع ← رفع ZIP ← الفحص ← النتائج والمعلومات الناقصة
   ← درجة الجاهزية ← دعوة ← بوابة العميل أو الفني ← سؤال RAG مع دليل
```

| التصنيف | المعنى | العدد |
|---|---|---|
| 🟢 **Core MVP** | على المسار الأساسي. بدونه لا يعمل الديمو | **13** |
| 🟡 **Later phase** | يُنشأ في مرحلته المسماة داخل Release 1.0 | **6** |
| ⚪ **Future** | خارج Release 1.0. موثّق ولا يُنشأ | **8** |

### الجدول الكامل

| # | الجدول | التصنيف | الهجرة |
|---|---|---|---|
| 1 | `profiles` | 🟢 Core | 001 · مرحلة 1 |
| 2 | `organizations` | 🟢 Core | 001 · مرحلة 1 |
| 3 | `organization_members` | 🟢 Core | 001 · مرحلة 1 |
| 4 | `clients` | 🟢 Core | 002 · مرحلة 2 |
| 5 | `projects` | 🟢 Core | 002 · مرحلة 2 |
| 6 | `project_members` | 🟢 Core | 003 · مرحلة 3 |
| 7 | `invites` | 🟢 Core | 003 · مرحلة 3 |
| 8 | `scans` | 🟢 Core | 004 · مرحلة 4 |
| 9 | `detected_services` | 🟢 Core | 004 · مرحلة 4 |
| 10 | `env_vars` | 🟢 Core | 004 · مرحلة 4 |
| 11 | `open_questions` | 🟢 Core | 004 · مرحلة 4 |
| 12 | `readiness_segments` | 🟢 Core | 005 · مرحلة 5 |
| 13 | `knowledge_chunks` | 🟢 Core | 006 · مرحلة 7 |
| 14 | `api_routes` | 🟡 Later | 004 · مرحلة 4 |
| 15 | `blockers` | 🟡 Later | 005 · مرحلة 5 |
| 16 | `ownership_ledger` | 🟡 Later | 005 · مرحلة 5 |
| 17 | `checklist_items` | 🟡 Later | 005 · مرحلة 6 |
| 18 | `documents` | 🟡 Later | 006 · مرحلة 7 |
| 19 | `chat_messages` | 🟡 Later | 006 · مرحلة 7 |
| 20 | `scan_events` | ⚪ Future | — |
| 21 | `project_files` | ⚪ Future | — |
| 22 | `dependency_nodes` | ⚪ Future | — |
| 23 | `dependency_edges` | ⚪ Future | — |
| 24 | `readiness_snapshots` | ⚪ Future | — |
| 25 | `risks` | ⚪ Future | — |
| 26 | `failure_simulations` | ⚪ Future | — |
| 27 | `subscriptions` | ⚪ Future | — |
| 28 | `activity_log` | ⚪ Future | — |

### لماذا أُخرجت هذه من Release 1.0

- **`scan_events`** — الفحص يجري في المتصفح ([ADR-0002](adr/0002-scan-in-browser-worker.md))، والتقدّم حالة محلية لا صفوف في قاعدة بيانات. لا معنى لكتابة سجل حي في جدول لعملية تنتهي في نفس التبويب.
- **`project_files`** — لا نحتفظ بشجرة ملفات المشروع. ما يُخزَّن هو المقاطع المفهرسة في `knowledge_chunks` ومعها `path` و`line_start/end`.
- **`dependency_nodes` / `edges`** — خريطة الاعتمادات تُشتق من `detected_services` وتُحسب في الواجهة. جدولان لتخزين ما يمكن اشتقاقه = ازدواج بلا مقابل.
- **`risks` · `failure_simulations` · `subscriptions`** — أقسام عرض في وثيقة التسليم، تُخزَّن كأقسام في `documents`. تصير جداول يوم تُستعلم ويُصفّى عليها.
- **`readiness_snapshots` · `activity_log`** — تاريخ وتحليلات، وكلاهما خارج المسار الأساسي.
- **`chat_threads` · `chat_citations`** — مدموجان في `chat_messages`: الخيط عمود، والاستشهادات `jsonb` مبنيّ من `knowledge_chunks`. الفصل يصير مبرَّرًا يوم نستعلم الاستشهادات وحدها.

**النتيجة: 19 جدولًا في Release 1.0 بدل 27**، وتُنشأ على ست هجرات مع مراحلها لا دفعة واحدة.

---

## 1. قواعد عامة

1. **لا عمود لقيمة سرية في أي جدول.** انظر [ADR-0001](adr/0001-never-store-secret-values.md). الجدول `env_vars` يحمل `name` و`location` فقط، ولا يحمل `value` — والقاعدة مفروضة بـ `CHECK` وتعليق على الجدول.
2. **كل جدول قابل للوصول من المتصفح عليه RLS مفعّل.** لا استثناء.
3. `id uuid primary key default gen_random_uuid()` في كل الجداول ما لم يُذكر خلاف ذلك.
4. `created_at timestamptz not null default now()` في كل الجداول.
5. الحذف: `on delete cascade` من المشروع إلى نتائج فحصه؛ و`on delete restrict` من المؤسسة إلى مشاريعها.

### النموذج الهجين للنصوص (معتمد)

ثلاثة أنواع من النصوص، ولكل نوع مكان واحد:

| النوع | المثال | التخزين |
|---|---|---|
| **نص واجهة** | «جاهزية التسليم» · رسائل الخطأ | `messages/{ar,en}.json` — **لا يدخل قاعدة البيانات** |
| **نص مُدخل** | `clients.name` · `projects.name` · بريد · إجابة البائع | `text` عادي — لا يُترجم |
| **نص مولَّد** | شرح خدمة · وثيقة تسليم · ملخص مخاطرة | `jsonb` بلاحقة `_i18n` |

```sql
create domain i18n_text as jsonb
  check (value ? 'ar' and value ? 'en');
```

القيد يضمن **وجود** المفتاحين. أما النوع وعدم الفراغ فيتحقق منهما التطبيق عبر `lib/i18n/localized.ts` قبل كل كتابة — لا كتابة مباشرة لعمود `_i18n` بلا المرور به.

**قاعدة عملية**: إن كان النص يظهر بنفس الصيغة لكل المشاريع فهو نص واجهة ومكانه ملف الترجمة. إن اختلف من مشروع لآخر ووُلِّد بالذكاء الاصطناعي فهو `_i18n`. إن كتبه المستخدم فهو `text`.

---

## 2. الهوية والمؤسسات

```sql
-- ملف المستخدم، مرتبط بـ auth.users في Supabase
create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null,
  locale      text not null default 'ar' check (locale in ('ar','en')),
  created_at  timestamptz not null default now()
);

-- مساحة عمل البائع (وكالة أو مطور مستقل)
create table organizations (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  support_email        text,
  default_support_days int not null default 90,
  created_at           timestamptz not null default now()
);

create table organization_members (
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id         uuid not null references profiles(id)      on delete cascade,
  role            text not null default 'member' check (role in ('owner','member')),
  created_at      timestamptz not null default now(),
  primary key (organization_id, user_id)
);

-- العميل: سجل، لا حساب دخول
create table clients (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name            text not null,
  contact_name    text,
  contact_email   text,
  created_at      timestamptz not null default now()
);
create index on clients (organization_id);
```

---

## 3. المشاريع والوصول

```sql
-- الحالة حكم، منفصلة عن الدرجة. انظر ADR-0003.
create type readiness_status as enum
  ('draft','scanning','needs_action','ready','approved');

-- ZIP فقط في Release 1.0. 'github' غير موجود كقيمة حتى يصير التكامل حقيقيًا.
create type source_type as enum ('zip');

create table projects (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references organizations(id) on delete restrict,
  client_id        uuid references clients(id) on delete set null,
  name             text not null,                 -- نص مُدخل، لا يُترجم
  reference_code   text unique not null,          -- TSL-2026-014
  source           source_type not null default 'zip',
  stack            text[],                        -- ['Next.js','Supabase']

  -- الدرجة والحالة عمودان منفصلان — ADR-0003
  readiness_score  smallint not null default 0
                     check (readiness_score between 0 and 100),
  readiness_status readiness_status not null default 'draft',
  rubric_version   text,                          -- نظام الحساب المستخدم
  score_computed_at timestamptz,

  support_ends_on  date,
  last_scanned_at  timestamptz,
  created_by       uuid not null references profiles(id),
  created_at       timestamptz not null default now(),

  -- الدرجة والحالة يتغيّران معًا فقط
  constraint score_has_rubric check (
    (score_computed_at is null) or (rubric_version is not null)
  )
);
create index on projects (organization_id, readiness_status);
create index on projects (client_id);
```

**قاعدة `ready`** تُفرض في `features/readiness` وتُختبر بوحدة: الحالة تصير `ready` فقط إذا `readiness_score >= 80` **و** لا مانع حرج مفتوح **و** يوجد فحص ناجح **و** لا سؤال `interview` معلّق. لا مسار كتابة آخر يضع `ready`.

```sql
-- ثلاثة أدوار. 'audit' غير موجود كقيمة في Release 1.0.
create type project_role as enum ('seller','client','technician');

-- العضوية: الوصول الفعلي للمشروع
create table project_members (
  project_id  uuid not null references projects(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  role        project_role not null,
  invite_id   uuid,                                -- الدعوة التي أنتجت العضوية
  joined_at   timestamptz not null default now(),
  revoked_at  timestamptz,                         -- سحب الوصول، منفصل عن إلغاء الدعوة
  primary key (project_id, user_id)
);
create index on project_members (user_id) where revoked_at is null;
```

### الدعوات

```sql
create type invite_status as enum
  ('not_sent','sent','opened','accepted','revoked','expired');

create table invites (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references projects(id) on delete cascade,

  -- الرمز الكامل لا يُخزَّن. يُعرض للبائع مرة واحدة عند الإصدار.
  code_hash    text not null unique,               -- sha256(code + pepper)
  code_prefix  text not null,                      -- 'TSL-NOOR' للعرض والبحث

  role         project_role not null check (role in ('client','technician')),
  recipient_name  text,
  recipient_email text,
  status       invite_status not null default 'not_sent',
  expires_at   timestamptz not null,
  sent_at      timestamptz,
  opened_at    timestamptz,
  accepted_at  timestamptz,
  accepted_by  uuid references profiles(id),
  revoked_at   timestamptz,
  created_by   uuid not null references profiles(id),
  created_at   timestamptz not null default now(),

  -- دعوة مقبولة يجب أن تحمل من قبلها ومتى
  constraint accepted_needs_actor check (
    (status <> 'accepted') or (accepted_by is not null and accepted_at is not null)
  )
);
create index on invites (project_id);
```

**الرمز مخزَّن كـ hash**: `sha256(normalize(code) + INVITE_CODE_PEPPER)`. الرمز الكامل يُعرض للبائع مرة واحدة عند الإصدار ولا يُسترجع بعدها — «نسخ الرمز» في المرجع يصير «نسخ الرابط» المتاح إلى حين إغلاق الصفحة. تسرّب قاعدة البيانات لا يمنح أحدًا رمزًا صالحًا.

**الاستهلاك لمرة واحدة**: `redeem()` دالة `security definer` تعمل داخل معاملة واحدة — تتحقق من الحالة والانتهاء، تُنشئ `project_members`، وتضع `status='accepted'`. **لا مسار كتابة من طبقة المتصفح إطلاقًا**؛ سياسات RLS تمنع `INSERT`/`UPDATE` المباشر على `project_members`.

**الصلاحية مفروضة في ثلاث طبقات**: قاعدة البيانات (RLS) · الخادم (Server Action تتحقق من العضوية) · الواجهة (تُخفي ما لا يُسمح). الواجهة آخرها وأضعفها، ولا يُعتمد عليها وحدها.

**رسائل الخطأ الأربع** (منقولة حرفيًا من المرجع): `unknown` · `used_by_other` · `revoked` · `expired`. تُعاد كرمز، والنص من ملفات الترجمة لا من قاعدة البيانات.

**انتهاء الصلاحية** يُحسب بالمقارنة مع `now()` عند كل محاولة — لا نعتمد على مهمة مجدولة تحدّث `status` إلى `expired`.

**الرابط** يُبنى من `NEXT_PUBLIC_SITE_URL`: `{SITE_URL}/{locale}/invite/{code}` — لا نطاق مكتوب في الكود.

---

## 4. الفحص والحقائق

```sql
create type scan_status as enum ('queued','running','done','failed');
create type fact_source as enum ('parsed','inferred');

create table scans (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references projects(id) on delete cascade,
  status        scan_status not null default 'queued',
  commit_sha    text,
  files_scanned int not null default 0,
  storage_path  text,                    -- لقطة ZIP في Supabase Storage
  started_at    timestamptz,
  finished_at   timestamptz,
  error_message text,
  triggered_by  uuid references profiles(id),
  created_at    timestamptz not null default now()
);
create index on scans (project_id, created_at desc);

-- سجل الفحص المباشر — يُبَث عبر SSE أثناء التشغيل
create table scan_events (
  id            bigserial primary key,
  scan_id       uuid not null references scans(id) on delete cascade,
  offset_ms     int not null,            -- الزمن منذ بدء الفحص
  kind          text not null check (kind in ('info','ok','ai','warn','done')),
  message_i18n  i18n_text not null,
  created_at    timestamptz not null default now()
);
create index on scan_events (scan_id, offset_ms);

create table project_files (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references projects(id) on delete cascade,
  scan_id      uuid not null references scans(id)    on delete cascade,
  path         text not null,
  language     text,
  size_bytes   int,
  content_sha  text,
  unique (scan_id, path)
);
create index on project_files (project_id);
```

### الخدمات ومتغيرات البيئة والمسارات

```sql
create table detected_services (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references projects(id) on delete cascade,
  scan_id        uuid not null references scans(id)    on delete cascade,
  service_key    text not null,                 -- openai · supabase · stripe
  name           text not null,
  category       text check (category in
                   ('database','payments','email','ai','hosting','auth','other')),
  evidence_path  text,                          -- app/api/chat/route.ts
  evidence_line  int,                           -- 42
  source         fact_source not null,
  created_at     timestamptz not null default now(),
  unique (scan_id, service_key)
);

-- ⚠ لا عمود value هنا ولن يُضاف. انظر ADR-0001.
create table env_vars (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references projects(id) on delete cascade,
  scan_id       uuid not null references scans(id)    on delete cascade,
  name          text not null,
  is_sensitive  boolean not null default true,
  found_in_path text,
  found_in_line int,
  note_i18n     i18n_text,
  unique (scan_id, name),

  -- حارس صريح: الاسم وحده، لا قيمة مضمّنة
  constraint name_is_identifier_only
    check (name ~ '^[A-Z_][A-Z0-9_]*$' and length(name) <= 128)
);
comment on table env_vars is
  'أسماء متغيرات البيئة ومواضعها فقط. تخزين أي قيمة سرية ممنوع — ADR-0001.';

create table api_routes (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null references projects(id) on delete cascade,
  scan_id           uuid not null references scans(id)    on delete cascade,
  method            text not null,
  path              text not null,
  auth_mode         text,                       -- public · auth · signed · rate_limited
  description_i18n  i18n_text,
  source            fact_source not null,
  unique (scan_id, method, path)
);
```

### خريطة الاعتمادات

```sql
create table dependency_nodes (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null references projects(id) on delete cascade,
  node_key          text not null,              -- front · api · db · openai
  name_i18n         i18n_text not null,
  kind_i18n         i18n_text,
  role_i18n         i18n_text,
  owner_side        text check (owner_side in ('developer','client','in_code')),
  failure_i18n      i18n_text,
  icon              text,
  unique (project_id, node_key)
);

create table dependency_edges (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references projects(id) on delete cascade,
  from_node_id uuid not null references dependency_nodes(id) on delete cascade,
  to_node_id   uuid not null references dependency_nodes(id) on delete cascade,
  unique (from_node_id, to_node_id)
);
```

المواضع في المرجع مكتوبة بالبكسل. هنا **لا نخزّن إحداثيات** — التخطيط يُحسب في الواجهة من الرسم البياني، وإلا صارت الخريطة غير قابلة للتحديث مع تغيّر المشروع.

---

## 5. الجاهزية والتسليم

```sql
create table readiness_segments (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  scan_id     uuid references scans(id) on delete set null,
  segment_key text not null check (segment_key in
                ('documentation','ownership','subscriptions','run_deploy','backup_restore')),
  score       smallint not null check (score between 0 and 100),
  note_i18n   i18n_text,
  computed_at timestamptz not null default now(),
  unique (project_id, segment_key)
);

create table readiness_snapshots (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  score       smallint not null check (score between 0 and 100),
  segments    jsonb not null,
  computed_at timestamptz not null default now()
);
create index on readiness_snapshots (project_id, computed_at desc);
```

### أوزان الدرجة

الدرجة **محسوبة وحتمية**. في المرجع كانت `min(68 + الإجابات×5, 88)` وهي قيمة عرض ثابتة.

| القطاع | الوزن |
|---|---|
| `documentation` | 25% |
| `ownership` | 25% |
| `backup_restore` | 20% |
| `subscriptions` | 15% |
| `run_deploy` | 15% |

الأوزان تعيش في `src/features/readiness/rubric.ts` لا في قاعدة البيانات — قيمة واحدة للمنصة، وتغييرها قرار منتج لا بيانات. لكن **إصدار النظام يُخزَّن** مع كل درجة (`projects.rubric_version` و`readiness_segments.rubric_version`) حتى لا يُعاد تفسير درجة قديمة بأوزان جديدة.

**لا نموذج ذكاء اصطناعي يمنح درجة أو يعدّلها** ([ADR-0003](adr/0003-deterministic-readiness.md)). النموذج يستخرج ويشرح ويصنّف؛ الحساب في `compute()` وحدها.

### أسباب النقاط المفقودة

كل قطاع يحمل أسبابه، لأن درجة بلا تفسير غير مقبولة:

```sql
alter table readiness_segments
  add column rubric_version text not null,
  add column reasons jsonb not null default '[]'::jsonb;
  -- [{ "code": "no_backup_schedule", "delta": -40 }, ...]
```

`code` مفتاح في ملفات الترجمة، و`delta` النقاط المفقودة. النص المعروض من `messages/{ar,en}.json` — لا جملة جاهزة في قاعدة البيانات، وإلا لم تتبدّل مع اللغة.

### الموانع والمخاطر والمحاكاة

```sql
create table blockers (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  blocker_key text not null,
  text_i18n   i18n_text not null,
  owner_side  text not null check (owner_side in ('developer','client')),
  severity    text not null check (severity in ('warn','bad')),
  resolved_at timestamptz,
  unique (project_id, blocker_key)
);

create table risks (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  text_i18n   i18n_text not null,
  note_i18n   i18n_text,
  severity    text not null check (severity in ('warn','bad')),
  source      fact_source not null,
  resolved_at timestamptz
);

create table failure_simulations (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  name_i18n   i18n_text not null,
  verdict     text not null check (verdict in ('critical','partial','acceptable')),
  impact_i18n i18n_text not null,
  source      fact_source not null
);
```

### سجل الملكية والاشتراكات

```sql
create table ownership_ledger (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references projects(id) on delete cascade,
  service_key    text not null,
  name_i18n      i18n_text not null,
  icon           text,
  cost_label     text,                      -- '40 $ شهريًا' · '2.9% لكل عملية'
  cost_monthly   numeric(10,2),             -- للتجميع؛ null لغير الدوري
  currency       text default 'USD',
  owner_side     text not null default 'developer'
                   check (owner_side in ('developer','client')),
  impact_i18n    i18n_text,
  transferred_at timestamptz,
  transferred_by uuid references profiles(id),
  unique (project_id, service_key),

  constraint transfer_is_recorded check (
    (transferred_at is null and transferred_by is null) or
    (transferred_at is not null and transferred_by is not null)
  )
);

create table subscriptions (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references projects(id) on delete cascade,
  service_key   text,
  name_i18n     i18n_text not null,
  purpose_i18n  i18n_text,
  cost_amount   numeric(10,2),
  currency      text default 'USD',
  renews_on     date,
  ends_on       date,
  unique (project_id, service_key)
);
```

### قائمة اعتماد الاستلام

```sql
create table checklist_items (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references projects(id) on delete cascade,
  item_key     text not null check (item_key in
                 ('docs','cost','accounts','backup','support')),
  title_i18n   i18n_text not null,
  note_i18n    i18n_text,
  sort_order   smallint not null default 0,
  approved_at  timestamptz,
  approved_by  uuid references profiles(id),
  unique (project_id, item_key),

  constraint approval_is_stamped check (
    (approved_at is null and approved_by is null) or
    (approved_at is not null and approved_by is not null)
  )
);
```

**قاعدة الاعتماد**: سياسة RLS تسمح بـ `UPDATE` على `approved_at` فقط لعضو دوره `client`. البائع لا يستطيع الاعتماد نيابة عن العميل حتى لو حاول من طبقة الخادم — هذا وعد منتج، لا مجرد إخفاء زر.

---

## 6. الوثائق والمساعد (RAG)

```sql
create extension if not exists vector;

create type doc_status as enum ('draft','needs_review','approved');

create table documents (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references projects(id) on delete cascade,
  section_key   text not null,
  title_i18n    i18n_text not null,
  body_i18n     i18n_text not null,
  status        doc_status not null default 'draft',
  version       text not null,
  built_from_commit text,
  scan_id       uuid references scans(id) on delete set null,
  updated_at    timestamptz not null default now(),
  unique (project_id, section_key, version)
);
```

**اكتشاف القسم القديم** لا يحتاج عمودًا: القسم قديم إذا `documents.built_from_commit <> projects.current_commit`. يُعرض كـ view.

### الفهرس المتجهي

```sql
create type chunk_kind as enum ('file','document','answer');

create table knowledge_chunks (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references projects(id) on delete cascade,
  kind          chunk_kind not null,

  -- المصدر: أحد الثلاثة حسب kind
  file_id       uuid references project_files(id)  on delete cascade,
  document_id   uuid references documents(id)      on delete cascade,
  question_id   uuid,                              -- إجابة بائع مضافة للمعرفة

  path          text,                              -- lib/mail.ts
  line_start    int,
  line_end      int,
  locale        text check (locale in ('ar','en')),
  content       text not null,
  token_count   int,
  embedding     vector(1536),
  created_at    timestamptz not null default now(),

  constraint one_source_only check (
    (file_id is not null)::int + (document_id is not null)::int
      + (question_id is not null)::int = 1
  )
);

create index on knowledge_chunks
  using hnsw (embedding vector_cosine_ops);
create index on knowledge_chunks (project_id, kind);
```

**لماذا جدول واحد لا ثلاثة**: الاسترجاع يحتاج بحثًا واحدًا عبر الكود والوثائق وإجابات البائع معًا. ثلاثة جداول تعني ثلاثة استعلامات ودمج نتائج يدويًا — تعقيد بلا مقابل. القيد `one_source_only` يحفظ الانضباط.

**الفصل حسب الدور**: بوابة العميل لا يجوز أن تُرجع مقاطع `kind='file'`. التصفية في `features/rag` وفي سياسة RLS معًا.

### المحادثة والدليل

```sql
create table chat_threads (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  portal      text not null check (portal in ('seller','client','technician')),
  created_at  timestamptz not null default now()
);

create table chat_messages (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references chat_threads(id) on delete cascade,
  role        text not null check (role in ('user','assistant')),
  content     text not null,
  escalated   boolean not null default false,
  question_id uuid,                          -- السؤال المفتوح الناتج عن التصعيد
  created_at  timestamptz not null default now()
);
create index on chat_messages (thread_id, created_at);

-- الدليل المرفق بكل إجابة — بلا دليل لا تُعرض الإجابة
create table chat_citations (
  id          uuid primary key default gen_random_uuid(),
  message_id  uuid not null references chat_messages(id) on delete cascade,
  chunk_id    uuid references knowledge_chunks(id) on delete set null,
  claim       text not null,
  snippet     text not null,
  path        text,
  line_start  int,
  line_end    int,
  method      fact_source not null
);
```

### الأسئلة المفتوحة

```sql
create type question_kind   as enum ('interview','escalation');
create type question_status as enum ('pending','answered','dismissed');

create table open_questions (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references projects(id) on delete cascade,
  kind           question_kind not null,
  question_key   text,                       -- owner · restore · domain · support
  question_i18n  i18n_text not null,
  why_i18n       i18n_text,
  asked_by       uuid references profiles(id),
  status         question_status not null default 'pending',
  answer         text,
  answered_by    uuid references profiles(id),
  answered_at    timestamptz,
  indexed_at     timestamptz,                -- متى دخلت الإجابة قاعدة المعرفة
  created_at     timestamptz not null default now(),

  constraint answer_is_attributed check (
    (status <> 'answered') or
    (answer is not null and answered_by is not null and answered_at is not null)
  )
);
create index on open_questions (project_id, status);
```

هذا الجدول يخدم **الحالتين**: أسئلة الاستكمال في المعالج (`interview`) وتصعيدات المساعد (`escalation`). الشاشة «أسئلة بلا إجابة» تقرأ منه بـ `status='pending'`.

---

## 7. النشاط والإشعارات

```sql
create table activity_log (
  id              bigserial primary key,
  organization_id uuid references organizations(id) on delete cascade,
  project_id      uuid references projects(id)      on delete cascade,
  actor_id        uuid references profiles(id),
  kind            text not null,     -- scan_finished · invite_opened · ownership_transferred
  payload         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index on activity_log (organization_id, created_at desc);
create index on activity_log (project_id, created_at desc);
```

النصوص المعروضة في «آخر النشاطات» تُبنى في الواجهة من `kind` + `payload` عبر ملفات الترجمة — لا نخزّن جملة جاهزة، وإلا لم تتبدّل مع تغيير اللغة.

---

## 8. سياسات RLS

### الدوال المساعدة

```sql
create or replace function is_project_member(p uuid, roles project_role[])
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from project_members
    where project_id = p and user_id = auth.uid()
      and revoked_at is null and role = any(roles)
  );
$$;

create or replace function is_org_member(o uuid)
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from organization_members
    where organization_id = o and user_id = auth.uid()
  );
$$;
```

### مصفوفة الوصول

ثلاثة أدوار. لا `audit` في Release 1.0.

| الجدول | seller | client | technician |
|---|---|---|---|
| `projects` | قراءة + كتابة | قراءة | قراءة |
| `clients` · `organizations` | قراءة + كتابة | — | — |
| `invites` | قراءة + كتابة | — | — |
| `scans` | قراءة | — | قراءة |
| `env_vars` · `api_routes` | قراءة | **—** | قراءة |
| `detected_services` | قراءة | قراءة (الشرح فقط) | قراءة |
| `readiness_segments` · `blockers` | قراءة | قراءة | قراءة |
| `ownership_ledger` | قراءة + تأكيد النقل | قراءة | — |
| `checklist_items` | قراءة | **قراءة + اعتماد** | — |
| `documents` | قراءة + كتابة | قراءة (أقسام العميل) | قراءة |
| `knowledge_chunks` | الكل | `document` + `answer` فقط | الكل |
| `chat_messages` | رسائله | رسائله | رسائله |
| `open_questions` | قراءة + إجابة | إنشاء تصعيد | إنشاء تصعيد |

**عزل المشاريع مطلق**: كل سياسة تمرّ بـ `is_project_member(project_id, …)`. لا استعلام يعيد صفًا من مشروع لا ينتمي إليه المستخدم — بما فيها البحث الدلالي في `knowledge_chunks`، حيث `project_id` شرط في الاستعلام **وفي السياسة معًا**.

بوابة العميل **لا ترى** `env_vars` ولا `api_routes` ولا سجل الفحص — العميل جهة أعمال لا جهة تقنية. المرجع يفعل ذلك بصريًا؛ نحن نفرضه في قاعدة البيانات.

### نموذج سياسة

```sql
alter table checklist_items enable row level security;

create policy checklist_read on checklist_items for select
  using (is_project_member(project_id,
         array['seller','client','technician']::project_role[]));

-- الاعتماد للعميل وحده
create policy checklist_approve on checklist_items for update
  using      (is_project_member(project_id, array['client']::project_role[]))
  with check (is_project_member(project_id, array['client']::project_role[]));
```

اختبار قبول لهذه السياسة تحديدًا: محاولة اعتماد بند من حساب `seller` **يجب أن تُرفض من قاعدة البيانات**، لا أن يُخفى الزر فقط.

---

## 9. مخطط العلاقات

```
organizations ─┬─▶ organization_members ─▶ profiles
               ├─▶ clients
               └─▶ projects ─┬─▶ project_members ─▶ profiles
                             ├─▶ invites
                             ├─▶ scans ─┬─▶ scan_events
                             │          ├─▶ project_files ─▶ knowledge_chunks
                             │          ├─▶ detected_services
                             │          ├─▶ env_vars        (بلا قيم)
                             │          └─▶ api_routes
                             ├─▶ dependency_nodes ─▶ dependency_edges
                             ├─▶ readiness_segments · readiness_snapshots
                             ├─▶ blockers · risks · failure_simulations
                             ├─▶ ownership_ledger · subscriptions
                             ├─▶ checklist_items
                             ├─▶ documents ─▶ knowledge_chunks
                             ├─▶ open_questions ─▶ knowledge_chunks
                             └─▶ chat_threads ─▶ chat_messages ─▶ chat_citations
```

**Release 1.0: 19 جدولًا على ست هجرات** · **الامتدادات: `pgvector` · `pgcrypto`**
(المخطط المرجعي كامل 27 جدولًا؛ التصنيف في §0.)

---

## 10. قرارات محسومة ونقاط مفتوحة

**محسوم**

1. **النموذج الهجين للنصوص** — ملفات ترجمة للواجهة · `text` للمُدخل · `_i18n` للمولَّد. التحقق من البنية في التطبيق.
2. **ثلاثة أدوار** — `seller` · `client` · `technician`. `audit` ليس قيمة في `project_role`.
3. **`source_type` بقيمة واحدة `zip`** — GitHub يُضاف كقيمة يوم يصير التكامل حقيقيًا.
4. **فصل `readiness_score` عن `readiness_status`** + `rubric_version` + `reasons`.
5. **رمز الدعوة مخزَّن كـ hash**، ويُعرض مرة واحدة.
6. **بناء تدريجي للجداول** — ست هجرات مع مراحلها.

**مفتوح — يُحسم قبل المرحلة 7**

- **`vector(1536)`** يفترض نموذج تضمين بهذا البعد. تغيير النموذج لاحقًا = إعادة فهرسة كاملة. يُثبَّت مع اختيار المزوّد.
- **الاحتفاظ بالفحوص**: كل فحص يبقى صفًا في `scans` مع حقائقه. أقترح الاحتفاظ بآخر ثلاثة وحذف الأقدم — يُطبَّق عند ظهور أول مشروع بأكثر من ثلاثة فحوص.
