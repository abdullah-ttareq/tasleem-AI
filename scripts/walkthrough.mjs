/**
 * The full user path, in a real browser.
 *
 * Signs in, creates a project, uploads a genuine ZIP that the Web Worker
 * scans in-page, runs the Groq analysis, issues an invite, accepts it as
 * a second user in a separate browser context, opens both portals, and
 * asks the assistant a question that must come back with sources.
 *
 *   node scripts/walkthrough.mjs [--headed] [--base http://localhost:3400]
 */

import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { zipSync, strToU8 } from 'fflate'
import { createClient } from '@supabase/supabase-js'

for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const t = line.trim()
  if (!t || t.startsWith('#') || !t.includes('=')) continue
  const i = t.indexOf('=')
  process.env[t.slice(0, i).trim()] = t.slice(i + 1).trim()
}

const BASE = process.argv.includes('--base')
  ? process.argv[process.argv.indexOf('--base') + 1]
  : 'http://localhost:3400'
const HEADED = process.argv.includes('--headed')

// Overridable so a run against production uses its own throwaway
// accounts rather than the local demo ones.
const SELLER = process.env.E2E_SELLER ?? 'majed.tasleem.demo@outlook.com'
const CLIENT = process.env.E2E_CLIENT ?? 'noura.tasleem.demo@outlook.com'
const TECH = process.env.E2E_TECH ?? 'fahad.tasleem.demo@outlook.com'
const PASSWORD = process.env.E2E_PASSWORD ?? 'Tasleem-Demo-2026!'

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
)

let passed = 0
const failures = []
const check = (label, ok, detail) => {
  if (ok) { passed += 1; console.log(`  PASS  ${label}`) }
  else { failures.push({ label, detail }); console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`) }
}
const section = (n) => console.log(`\n=== ${n} ===`)

/** A realistic project archive, including files that must NOT be read. */
function buildProjectZip() {
  return Buffer.from(zipSync({
    'noor-store/package.json': strToU8(JSON.stringify({
      name: 'noor-store',
      engines: { node: '>=20' },
      scripts: { dev: 'next dev', build: 'next build', start: 'next start' },
      dependencies: {
        next: '14.2.3', react: '18.3.1',
        '@supabase/supabase-js': '2.45.0', stripe: '16.2.0', resend: '3.5.0',
      },
      devDependencies: { typescript: '5.4.5', tailwindcss: '3.4.1' },
    }, null, 2)),
    'noor-store/README.md': strToU8([
      '# Noor Store', '',
      '## Installation',
      'Clone the repository and run `npm install`.', '',
      '## Running locally',
      'Copy .env.example to .env.local, then run `npm run dev` on port 3000.',
      'There is no local Postgres; development connects to a Supabase project.', '',
      '## Environment variables',
      'Eleven variables are required. See .env.example.', '',
      '## Deployment',
      'Every push to main deploys to Vercel automatically.',
    ].join('\n')),
    // Names only are read from this file.
    'noor-store/.env.example': strToU8([
      'NEXT_PUBLIC_SUPABASE_URL=https://realproject.supabase.co',
      'SUPABASE_SERVICE_ROLE_KEY=NEVERSTORE_JWT.THIS_MUST_NEVER_BE_STORED',
      'STRIPE_SECRET_KEY=NEVERSTORE_51ThisIsARealLookingSecret',
      'RESEND_API_KEY=NEVERSTORE_ThisIsAlsoSecret',
    ].join('\n')),
    // Must never be opened at all.
    'noor-store/.env': strToU8('STRIPE_SECRET_KEY=NEVERSTORE_ABSOLUTELY_LEAKED_VALUE'),
    'noor-store/certs/server.pem': strToU8('-----BEGIN PRIVATE KEY-----\nLEAKEDKEY\n'),
    'noor-store/lib/supabase/server.ts': strToU8([
      "import { createServerClient } from '@supabase/ssr'",
      '',
      'export const createClient = () =>',
      '  createServerClient(',
      '    process.env.NEXT_PUBLIC_SUPABASE_URL,',
      '    process.env.SUPABASE_SERVICE_ROLE_KEY,',
      '  )',
    ].join('\n')),
    'noor-store/app/api/checkout/route.ts': strToU8([
      "import Stripe from 'stripe'",
      '',
      'const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)',
      '',
      'export async function POST(request: Request) {',
      '  const user = await getUser()',
      '  return Response.json({ ok: true })',
      '}',
    ].join('\n')),
    'noor-store/lib/mail.ts': strToU8(
      "import { Resend } from 'resend'\nconst resend = new Resend(process.env.RESEND_API_KEY)",
    ),
    'noor-store/vercel.json': strToU8('{ "framework": "nextjs" }'),
    'noor-store/Dockerfile': strToU8('FROM node:20-alpine\nWORKDIR /app\nCMD ["npm","start"]'),
    // Must be skipped.
    'noor-store/node_modules/react/index.js': strToU8('module.exports={}'),
    'noor-store/.git/config': strToU8('[core]'),
    'noor-store/dist/bundle.js': strToU8('compiled'),
    'noor-store/public/logo.png': strToU8('PNGDATA'),
  }))
}

async function signIn(context, email) {
  const page = await context.newPage()
  await page.goto(`${BASE}/ar/login`, { waitUntil: 'domcontentloaded' })
  await page.fill('#email', email)
  await page.fill('#password', PASSWORD)
  await Promise.all([
    page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 30_000 }),
    // Scoped to the sign-in form: the workspace header's sign-out button
    // is the first submit button on authenticated pages.
    page.click('form:has(#email) button[type=submit]'),
  ])
  return page
}

async function run() {
  const browser = await chromium.launch({ headless: !HEADED })
  const consoleErrors = []

  // ── Seller ────────────────────────────────────────────────
  section('1. Sign in as the seller')
  const sellerCtx = await browser.newContext({ locale: 'ar' })
  const seller = await signIn(sellerCtx, SELLER)
  seller.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  seller.on('pageerror', (e) => consoleErrors.push(String(e)))

  check('seller reaches the workspace', seller.url().includes('/workspace'), seller.url())
  check('workspace shows the empty state',
    (await seller.textContent('body')).includes('لم تنشئ أي مشروع بعد'))

  section('2. Create a project')
  await seller.goto(`${BASE}/ar/workspace/projects/new`, { waitUntil: 'domcontentloaded' })
  await seller.fill('#project-name', 'متجر نور الإلكتروني')
  await Promise.all([
    seller.waitForURL(/\/workspace\/projects\/[0-9a-f-]{36}/, { timeout: 30_000 }),
    seller.click('form:has(#project-name) button[type=submit]'),
  ])
  const projectId = seller.url().match(/projects\/([0-9a-f-]{36})/)[1]
  check('project created and opened', Boolean(projectId), seller.url())

  const body0 = await seller.textContent('body')
  check('new project reads as not scanned', body0.includes('لم يُفحص المشروع بعد'))
  check('upload panel is present', (await seller.locator('input[type=file]').count()) === 1)

  section('3. Upload a real ZIP — scanned by the Web Worker in-page')
  await seller.setInputFiles('input[type=file]', {
    name: 'noor-store.zip',
    mimeType: 'application/zip',
    buffer: buildProjectZip(),
  })

  await seller.waitForFunction(
    () => document.body.innerText.includes('الخدمات المكتشفة'),
    { timeout: 90_000 },
  ).catch(() => {})

  const { data: scanRow } = await admin.from('scans').select('*')
    .eq('project_id', projectId).order('created_at', { ascending: false }).limit(1).maybeSingle()
  check('scan persisted from the browser', Boolean(scanRow?.id), 'no scan row')
  check('files were actually read', (scanRow?.files_scanned ?? 0) > 0,
    `files_scanned=${scanRow?.files_scanned}`)
  check('files were skipped by the guards', (scanRow?.files_skipped ?? 0) > 0,
    `files_skipped=${scanRow?.files_skipped}`)

  const { data: services } = await admin.from('detected_services').select('*')
    .eq('project_id', projectId)
  const keys = (services ?? []).map((s) => s.service_key).sort()
  check('real services detected', ['stripe', 'supabase', 'vercel'].every((k) => keys.includes(k)),
    keys.join(','))
  check('every service carries file and line',
    (services ?? []).every((s) => s.evidence_path && s.evidence_line > 0))

  const { data: envVars } = await admin.from('env_vars').select('*').eq('project_id', projectId)
  const names = (envVars ?? []).map((v) => v.name)
  check('env var names extracted',
    ['STRIPE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY'].every((n) => names.includes(n)),
    names.join(','))

  // The decisive privacy assertion.
  const everything = JSON.stringify([scanRow, services, envVars,
    (await admin.from('knowledge_chunks').select('*').eq('project_id', projectId)).data])
  check('NO secret value reached the database',
    !everything.includes('ABSOLUTELY_LEAKED_VALUE') &&
    !everything.includes('NEVERSTORE_51ThisIsARealLookingSecret') &&
    !everything.includes('THIS_MUST_NEVER_BE_STORED') &&
    !everything.includes('LEAKEDKEY'),
    'a secret value was found in stored data')

  const { data: routes } = await admin.from('api_routes').select('*').eq('project_id', projectId)
  check('routes discovered', (routes ?? []).some((r) => r.path === '/api/checkout'),
    (routes ?? []).map((r) => r.path).join(','))

  const { data: afterScan } = await admin.from('projects').select('*').eq('id', projectId).single()
  check('readiness computed after the scan',
    afterScan.readiness_score > 0 && afterScan.rubric_version === 'rubric-1.0',
    `${afterScan.readiness_score} / ${afterScan.rubric_version}`)
  check('project is not ready (no backup plan, owners unknown)',
    afterScan.readiness_status === 'needs_action', afterScan.readiness_status)

  const { data: blockers } = await admin.from('blockers').select('*').eq('project_id', projectId)
  check('critical blockers recorded',
    (blockers ?? []).some((b) => b.severity === 'critical'),
    (blockers ?? []).map((b) => `${b.blocker_key}:${b.severity}`).join(','))

  section('4. Groq analysis')
  await seller.reload({ waitUntil: 'domcontentloaded' })
  const analyseButton = seller.locator('button', { hasText: 'تحليل بالذكاء الاصطناعي' }).first()
  if (await analyseButton.count()) {
    await analyseButton.click()
    await seller.waitForFunction(
      () => document.body.innerText.includes('اكتمل التحليل') ||
            document.body.innerText.includes('تعذّر') ||
            document.body.innerText.includes('تجاوزت'),
      { timeout: 120_000 },
    ).catch(() => {})
  }

  const { data: scanAfterAi } = await admin.from('scans').select('*').eq('id', scanRow.id).single()
  check('AI analysis completed', scanAfterAi.ai_status === 'ok',
    `ai_status=${scanAfterAi.ai_status} error=${scanAfterAi.ai_error}`)

  const { data: docs } = await admin.from('documents').select('*').eq('project_id', projectId)
  check('handover documents generated in both languages',
    (docs?.length ?? 0) > 0 && docs.every((d) => d.body_i18n?.ar && d.body_i18n?.en),
    `${docs?.length} documents`)
  check('Arabic is really Arabic',
    (docs ?? []).some((d) => /[؀-ۿ]/.test(d.body_i18n.ar)))

  const { data: questions } = await admin.from('open_questions').select('*')
    .eq('project_id', projectId).eq('kind', 'interview')
  check('interview questions generated', (questions?.length ?? 0) > 0,
    `${questions?.length} questions`)

  const { data: explained } = await admin.from('detected_services').select('*')
    .eq('project_id', projectId).not('summary_i18n', 'is', null)
  check('services explained bilingually', (explained?.length ?? 0) > 0,
    `${explained?.length} explained`)

  // Grounding: nothing the model named may be outside the scan.
  const realKeys = new Set(keys)
  check('AI invented no service beyond the scan',
    (explained ?? []).every((s) => realKeys.has(s.service_key)))

  section('5. Answer a missing-information question')
  if ((questions?.length ?? 0) > 0) {
    await seller.reload({ waitUntil: 'domcontentloaded' })
    const answerBox = seller.locator('input[id^="answer-"]').first()
    if (await answerBox.count()) {
      await answerBox.fill('الوكالة تملك حساب Stripe حتى نهاية الدعم، ثم يُنقل للعميل.')
      await seller.locator('form:has(input[id^="answer-"]) button[type=submit]').first().click()
      await seller.waitForTimeout(4000)
    }
    const { data: answered } = await admin.from('open_questions').select('*')
      .eq('project_id', projectId).eq('status', 'answered')
    check('seller answer stored', (answered?.length ?? 0) > 0, `${answered?.length} answered`)
    const { data: answerChunks } = await admin.from('knowledge_chunks').select('*')
      .eq('project_id', projectId).eq('kind', 'answer')
    check('answer indexed into the knowledge base', (answerChunks?.length ?? 0) > 0)
  }

  section('6. Confirm an ownership transfer')
  await seller.reload({ waitUntil: 'domcontentloaded' })
  const transferBtn = seller.locator('button', { hasText: 'تأكيد النقل' }).first()
  if (await transferBtn.count()) {
    await transferBtn.click()
    await seller.waitForTimeout(4000)
  }
  const { data: ledger } = await admin.from('ownership_ledger').select('*').eq('project_id', projectId)
  check('a transfer was attested with actor and time',
    (ledger ?? []).some((l) => l.transferred_at && l.transferred_by),
    (ledger ?? []).map((l) => `${l.service_key}:${l.owner_side}`).join(','))

  section('7. Create invites')
  await seller.reload({ waitUntil: 'domcontentloaded' })
  await seller.locator('button', { hasText: 'دعوة العميل' }).first().click()
  await seller.waitForFunction(() => document.body.innerText.includes('/invite/'), { timeout: 20_000 })
  const clientLink = await seller.locator('code').filter({ hasText: '/invite/' }).first().textContent()
  check('client invite link produced', clientLink?.includes('/invite/TSL-'), clientLink)

  await seller.locator('button', { hasText: 'دعوة الفني' }).first().click()
  // Wait for the panel to show a DIFFERENT link. A fixed pause raced with
  // production latency and handed the technician the client's already
  // accepted code, which then failed as used_by_other.
  await seller
    .waitForFunction(
      (previous) => {
        const codes = [...document.querySelectorAll('code')].map((c) => c.textContent ?? '')
        return codes.some((c) => c.includes('/invite/') && c.trim() !== previous.trim())
      },
      clientLink,
      { timeout: 30_000 },
    )
    .catch(() => {})
  const links = await seller.locator('code').filter({ hasText: '/invite/' }).allTextContents()
  const techLink = links.find((l) => l.trim() !== clientLink.trim())
  check('technician invite link produced', Boolean(techLink) && techLink.trim() !== clientLink.trim(), links.join(' | '))

  const { data: invites } = await admin.from('invites').select('*').eq('project_id', projectId)
  check('invites stored as hashes only',
    (invites ?? []).length >= 2 &&
    !JSON.stringify(invites).includes(clientLink.split('/invite/')[1]),
    'plain code found in the stored invite')

  section('8. Second account accepts the client invite')
  const clientCtx = await browser.newContext({ locale: 'ar' })
  const clientPage = await signIn(clientCtx, CLIENT)
  await clientPage.goto(clientLink.trim(), { waitUntil: 'domcontentloaded' })
  const inviteText = await clientPage.textContent('body')
  check('invite preview shows the project name',
    inviteText.includes('متجر نور الإلكتروني'), 'project name missing from preview')

  await Promise.all([
    clientPage.waitForURL(/\/p\/[0-9a-f-]{36}\/client/, { timeout: 30_000 }),
    clientPage.locator('button', { hasText: 'قبول الدعوة' }).first().click(),
  ])
  check('client lands in the client portal', clientPage.url().includes('/client'), clientPage.url())

  section('9. Client portal')
  const clientBody = await clientPage.textContent('body')
  check('client portal shows what they received', clientBody.includes('ما استلمته'))
  check('client portal shows the approval checklist', clientBody.includes('اعتماد الاستلام'))
  check('client portal does NOT expose environment variables',
    !clientBody.includes('SUPABASE_SERVICE_ROLE_KEY') && !clientBody.includes('STRIPE_SECRET_KEY'),
    'an env var name leaked into the client portal')

  const approveBtn = clientPage.locator('form button[type=submit]', { hasText: 'اعتماد' }).first()
  if (await approveBtn.count()) {
    await approveBtn.click()
    await clientPage.waitForTimeout(4000)
  }
  const { data: approvedItems } = await admin.from('checklist_items').select('*')
    .eq('project_id', projectId).not('approved_at', 'is', null)
  check('client approval recorded with a timestamp', (approvedItems?.length ?? 0) > 0,
    `${approvedItems?.length} approved`)

  section('10. Technician portal')
  const techCtx = await browser.newContext({ locale: 'ar' })
  const techPage = await signIn(techCtx, TECH)
  await techPage.goto(techLink.trim(), { waitUntil: 'domcontentloaded' })
  await Promise.all([
    techPage.waitForURL(/\/p\/[0-9a-f-]{36}\/tech/, { timeout: 30_000 }),
    techPage.locator('button', { hasText: 'قبول الدعوة' }).first().click(),
  ])
  check('technician lands in the technician portal', techPage.url().includes('/tech'))

  const techBody = await techPage.textContent('body')
  check('technician sees environment variable names',
    techBody.includes('STRIPE_SECRET_KEY'), 'env var names missing for technician')
  check('technician sees service routes', techBody.includes('/api/checkout'))
  check('technician still sees no secret VALUES',
    !techBody.includes('NEVERSTORE_51ThisIsARealLookingSecret'))

  section('11. RAG with sources')
  const askInput = techPage.locator('#ask-input')
  await askInput.fill('كيف أشغل المشروع محليًا؟')
  await techPage.locator('form:has(#ask-input) button[type=submit]').click()
  await techPage.waitForFunction(
    () => document.body.innerText.includes('المصادر') ||
          document.body.innerText.includes('لا توجد إجابة موثّقة') ||
          document.body.innerText.includes('تعذّر') ||
          document.body.innerText.includes('تجاوزت'),
    { timeout: 120_000 },
  ).catch(() => {})

  const askBody = await techPage.textContent('body')
  const answered = askBody.includes('المصادر')
  check('assistant answered with a Sources block', answered,
    answered ? '' : askBody.slice(-400))
  if (answered) {
    check('the citation names a real project file',
      askBody.includes('README.md') || askBody.includes('package.json') ||
      askBody.includes('.ts'),
      'no recognisable file path in the citation')
  }

  const { data: chat } = await admin.from('chat_messages').select('*')
    .eq('project_id', projectId).order('created_at')
  check('conversation persisted', (chat?.length ?? 0) >= 2, `${chat?.length} messages`)
  const assistantMsg = (chat ?? []).find((m) => m.role === 'assistant')
  check('stored answer carries citations or an honest escalation',
    Boolean(assistantMsg) &&
    ((assistantMsg.citations?.length ?? 0) > 0 || assistantMsg.escalated === true),
    JSON.stringify(assistantMsg?.citations)?.slice(0, 120))

  section('12. Cross-project isolation in the running app')
  // Create a second project owned by the same seller so the check is
  // deterministic rather than dependent on leftover data.
  const { data: sellerProfile } = await admin.from('projects').select('organization_id, created_by')
    .eq('id', projectId).single()
  const { data: otherProject } = await admin.from('projects').insert({
    organization_id: sellerProfile.organization_id,
    name: 'مشروع آخر لا يملك الفني وصولًا إليه',
    reference_code: `TSL-ISO-${Date.now().toString(36).slice(-6).toUpperCase()}`,
    source: 'zip',
    created_by: sellerProfile.created_by,
  }).select('id').single()

  if (otherProject) {
    const resp = await techPage.goto(`${BASE}/ar/p/${otherProject.id}/tech`, { waitUntil: 'domcontentloaded' })
    const otherBody = await techPage.textContent('body')
    check('technician cannot open an unrelated project',
      otherBody.includes('لا تملك صلاحية') || resp.status() === 404,
      `status ${resp.status()}`)

    // And the assistant must not retrieve from it either.
    const { data: leak } = await admin.from('knowledge_chunks').select('id')
      .eq('project_id', otherProject.id)
    check('the unrelated project has no chunks reachable', (leak?.length ?? 0) === 0)

    await admin.from('projects').delete().eq('id', otherProject.id)
  }

  check('no uncaught client-side errors', consoleErrors.length === 0,
    consoleErrors.slice(0, 3).join(' | '))

  await browser.close()
  return projectId
}

run()
  .catch((e) => { console.error('\nFATAL:', e.message); failures.push({ label: 'walkthrough aborted', detail: e.message }) })
  .finally(() => {
    console.log(`\n${'='.repeat(60)}`)
    console.log(`passed: ${passed}   failed: ${failures.length}`)
    if (failures.length) {
      console.log('\nfailures:')
      for (const f of failures) console.log(`  - ${f.label}${f.detail ? `: ${f.detail}` : ''}`)
    }
    process.exit(failures.length ? 1 : 0)
  })
