<div align="center">

# سلِّم · Tasleem AI

**سلّم المشروع، لا تسلّم الكود فقط.**
*Hand over the project, not just the code.*

`Next.js 15` · `TypeScript` · `Tailwind CSS 4` · `Supabase` · `Groq`

</div>

---

## English

### The problem

When an agency hands a project to its client, the handover usually ends with a zip file and a thank-you note. A month later the client discovers the OpenAI account is still in the developer's name, nobody knows how to restore the database, and the domain expires in two weeks. The project was delivered; the knowledge was not.

### The solution

Upload a project archive. Tasleem reads the code **in your browser**, extracts its services, dependencies and environment variable names **with the file and line that prove each one**, asks the seller for what code cannot reveal, computes a handover readiness score, and opens two portals — one for the client, one for the technician — plus an assistant that answers from the project's own files and shows its evidence with every answer.

### Four promises the code enforces

| Promise | How it is enforced |
|---|---|
| **Secret values are never read or stored** | `.env` and key files are never opened. `.env.example` is read for variable **names** only — the right-hand side of `=` is discarded before it reaches memory. The `env_vars` table has no value column and a `CHECK` that rejects anything but a bare identifier. ([ADR-0001](docs/adr/0001-never-store-secret-values.md)) |
| **Your code never leaves your machine in full** | Unzipping and extraction run in a `Web Worker`. Only the extracted facts and filtered text excerpts reach the server — never the archive. ([ADR-0002](docs/adr/0002-scan-in-browser-worker.md)) |
| **The readiness score is arithmetic** | A pure deterministic function with published weights. The model may explain and classify, but never scores. ([ADR-0003](docs/adr/0003-deterministic-readiness.md)) |
| **No answer without evidence** | Every assistant answer carries the file, the line, and how it was extracted. With no supporting passage it says so and escalates to the seller. |

### What it does

- **Real auth** — Supabase email/password, sessions, email confirmation when enabled.
- **Real ZIP scanning** — in-browser, with limits on archive size, file count, inflated size and inflation ratio; Zip Slip, path traversal and zip-bomb defences; executables and binaries refused; `node_modules`, `.git`, build output skipped.
- **Six extractors** — manifests (npm, pip, poetry, Go, Cargo, Composer), environment variable names, external services, HTTP routes, deployment signals, documentation coverage.
- **One AI request per scan** — a filtered summary, never per-file, never the whole project. Results are cached by content hash, so a refresh does not re-analyse.
- **Anti-fabrication guard** — any service or file path the model mentions that the scan did not find is dropped before storage.
- **Deterministic readiness** — five weighted segments, every lost point explained by a reason code.
- **Real invites** — CSPRNG codes, stored as salted hashes, seven-day expiry, single use, six states, revocable.
- **Two portals** — client (cost, accounts, approval checklist) and technician (services, routes, environment variables, docs).
- **RAG with sources** — PostgreSQL full-text search isolated by `project_id` in both the query and the RLS policy; project files are treated as data, never as instructions.

### Security model

Access is enforced in three layers, and the interface is the weakest of them:

1. **RLS** — every table has policies. A client cannot read `env_vars` at all. Only a client may approve a checklist item; the seller has no `UPDATE` policy on that table, so a seller attempting it is refused by the database, not by a hidden button.
2. **Server** — every Server Action validates its input with Zod and re-derives authority from the session. The readiness score is always recomputed from stored rows, never from what the browser sent.
3. **Interface** — hides what you cannot do. Never the only thing standing between you and the data.

Per-user daily quotas (3 analyses, 20 questions) are claimed atomically in Postgres, so a burst of parallel requests cannot overspend them.

### Running locally

```bash
git clone <repository-url>
cd tasleem-ai
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Serves on `http://localhost:3000` and redirects to `/ar`.

Apply the database schema once — see **Database setup** below.

### Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run type-check` | `tsc --noEmit` |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run verify` | All four, in order |

### Database setup

Open your Supabase project → **SQL Editor** → **New query**, paste the contents of [`supabase/apply-all.sql`](supabase/apply-all.sql), and run it. It is idempotent, so re-running is safe.

The six migrations in [`supabase/migrations/`](supabase/migrations) are the same content split by phase, for readers.

### Environment variables

Full list in [`.env.example`](.env.example). **Never commit real values.**

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Public, governed by RLS |
| `NEXT_PUBLIC_APP_URL` | yes | Origin used to build invite links |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | **Server only** |
| `GROQ_API_KEY` | yes | **Server only** |
| `GROQ_MODEL` | yes | Model id is configuration, never hard-coded |
| `INVITE_CODE_PEPPER` | optional | Falls back to the service role key |
| `AI_SCAN_LIMIT_PER_DAY` | optional | Default 3 |
| `AI_QUESTION_LIMIT_PER_DAY` | optional | Default 20 |
| `AI_MAX_INPUT_CHARS` | optional | Default 24000 |

`src/lib/env.ts` throws if browser code ever reaches for a server-only variable.

### Architecture

```
src/
├─ app/[locale]/          Routes; lang and dir come from the segment
├─ features/              Deep modules — the decisions live here
│  ├─ scanning/           Web Worker, safety limits, six extractors
│  ├─ readiness/          Pure, deterministic, no I/O and no AI
│  ├─ invites/            Hashed codes, six states, single-use redemption
│  ├─ ai/                 Server-only Groq provider + anti-fabrication guard
│  └─ rag/                Retrieval, citations, escalation
├─ components/            Presentational only
├─ lib/                   Supabase clients, env guard, i18n helpers
└─ styles/globals.css     Design tokens — no colour is hard-coded elsewhere
```

Components render; features decide. That split keeps readiness logic out of JSX.

### Testing

134 tests covering the parts where being wrong is expensive: path traversal and secret-file exclusion, the "no value ever escapes" property, extractor accuracy against a synthetic project, hostile archives (traversal, bombs, executables), readiness determinism and boundaries, the rule that a high score never overrides a critical blocker, invite code generation and hashing, and the anti-fabrication guard.

### Known limitations

- **ZIP source only.** GitHub integration is deferred and hidden from the UI entirely.
- **50 MB archive cap**, because scanning happens in the browser.
- **Scanning is session-bound**; closing the tab cancels it.
- **Retrieval is full-text, not vector.** Good for code and identifiers, weaker on paraphrase. The seam is in place for embeddings.
- **Two locales**: Arabic and English.
- **Three roles**: seller, client, technician. An auditor role is future work.
- The platform records an **attestation** of account ownership transfer; it does not perform the transfer.
- Invite emails are not sent automatically — the seller copies the link.

---

## عربي

### المشكلة

حين تسلّم وكالة برمجية مشروعًا لعميلها، ينتهي التسليم غالبًا بملف مضغوط ورسالة شكر. بعد شهر يكتشف العميل أن حساب الذكاء الاصطناعي ما زال باسم المطور، وأن لا أحد يعرف كيف تُستعاد قاعدة البيانات، وأن النطاق سينتهي بعد أسبوعين. المشروع سُلِّم، لكن المعرفة لم تُسلَّم.

### الحل

ارفع أرشيف المشروع. تقرأ المنصة الكود **داخل متصفحك**، وتستخرج الخدمات والاعتمادات وأسماء متغيرات البيئة **مع الملف والسطر اللذين يثبتان كل واحدة**، ثم تسأل البائع عمّا لا يكشفه الكود، وتحسب درجة جاهزية للتسليم، وتفتح بوابتين — للعميل وللفني — ومساعدًا يجيب من ملفات المشروع ويعرض دليله مع كل إجابة.

### أربعة وعود يفرضها الكود

| الوعد | كيف يُفرض |
|---|---|
| **القيم السرية لا تُقرأ ولا تُخزَّن** | ملفات `.env` والمفاتيح لا تُفتح إطلاقًا. من `.env.example` تُقرأ **الأسماء فقط**، ويُتلَف ما بعد `=` قبل وصوله للذاكرة. جدول `env_vars` بلا عمود للقيمة، وقيد `CHECK` يرفض أي شيء غير معرّف مجرّد |
| **الكود لا يغادر جهازك كاملًا** | فك الضغط والاستخلاص في `Web Worker`. يصل الخادم النتائج ومقاطع نصية مفلترة فقط، لا الأرشيف |
| **درجة الجاهزية حسابية** | دالة نقية حتمية بأوزان معلنة. النموذج يشرح ويصنّف، ولا يمنح درجة |
| **لا إجابة بلا دليل** | كل إجابة تحمل الملف والسطر وطريقة الاستخراج. وبلا مصدر تقول ذلك وتصعّد السؤال للبائع |

### نموذج الأمان

الصلاحية مفروضة في ثلاث طبقات، والواجهة أضعفها:

1. **RLS** — العميل لا يستطيع قراءة `env_vars` إطلاقًا. والاعتماد للعميل وحده: البائع بلا سياسة `UPDATE` على جدول القائمة، فمحاولته تُرفض من قاعدة البيانات لا بإخفاء زر.
2. **الخادم** — كل Server Action يتحقق بـ Zod ويعيد اشتقاق الصلاحية من الجلسة. والدرجة تُحسب دائمًا من الصفوف المخزّنة، لا مما أرسله المتصفح.
3. **الواجهة** — تخفي ما لا يُسمح به، ولا يُعتمد عليها وحدها.

### التشغيل

```bash
npm install
cp .env.example .env.local
npm run dev
```

ثم طبّق المخطط مرة واحدة: افتح **SQL Editor** في Supabase والصق محتوى [`supabase/apply-all.sql`](supabase/apply-all.sql).

### الحدود المعروفة

- **مصدر ZIP فقط.** تكامل GitHub مؤجّل ومخفي بالكامل.
- **حد 50 ميجابايت** لأن الفحص يجري في المتصفح.
- **الفحص مرتبط بالجلسة**؛ إغلاق التبويب يلغيه.
- **الاسترجاع نصي لا متجهي** — قوي على الكود والمعرّفات، أضعف على إعادة الصياغة.
- **لغتان فقط**: العربية والإنجليزية. **وثلاثة أدوار**: بائع، عميل، فني.
- المنصة تسجّل **إقرارًا** بنقل الملكية، ولا تنفّذ النقل تقنيًا.
- رسائل الدعوة لا تُرسل تلقائيًا — البائع ينسخ الرابط.

---

## Design reference

`design-reference/` holds the original interactive prototype. It is **read-only**: never modified, never copied into the build, and the `.dc.html` format appears nowhere in the shipped app. Every colour, font, radius and animation name in `src/styles/globals.css` was extracted from it verbatim.

## Documentation

| File | Contents |
|---|---|
| [`CONTEXT.md`](CONTEXT.md) | Domain glossary, Arabic and English |
| [`docs/architecture.md`](docs/architecture.md) | Screens, flows, design system, modules, scan safety limits |
| [`docs/database-schema.md`](docs/database-schema.md) | Full schema, table classification, RLS policies |
| [`docs/build-plan.md`](docs/build-plan.md) | Nine phases with acceptance criteria |
| [`docs/adr/`](docs/adr/) | Architecture decisions and their trade-offs |

## License

MIT — see [`LICENSE`](LICENSE).
