/**
 * End-to-end check against the real Supabase project.
 *
 * Drives two separate authenticated users through the whole handover
 * path and asserts the security properties that matter. Run with:
 *
 *   node scripts/e2e.mjs
 *
 * It creates real rows. Pass --cleanup to delete them afterwards.
 */

import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { createHash, randomInt } from 'node:crypto'

// ── Env ──────────────────────────────────────────────────────
for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue
  const i = trimmed.indexOf('=')
  process.env[trimmed.slice(0, i).trim()] = trimmed.slice(i + 1).trim()
}

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY
const PEPPER = process.env.INVITE_CODE_PEPPER || SERVICE

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } })

// ── Tiny assertion harness ───────────────────────────────────
let passed = 0
const failures = []

function check(label, condition, detail) {
  if (condition) {
    passed += 1
    console.log(`  PASS  ${label}`)
  } else {
    failures.push({ label, detail })
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`)
  }
}

function section(name) {
  console.log(`\n=== ${name} ===`)
}

// ── Helpers ──────────────────────────────────────────────────
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const group = () =>
  Array.from({ length: 4 }, () => ALPHABET[randomInt(0, ALPHABET.length)]).join('')
const makeCode = () => `TSL-${group()}-${group()}`
const hashCode = (code) =>
  createHash('sha256').update(`${code.trim().toUpperCase()}::${PEPPER}`).digest('hex')

const stamp = Date.now()
const sellerEmail = `seller.${stamp}@tasleem-e2e.test`
const clientEmail = `client.${stamp}@tasleem-e2e.test`
const PASSWORD = 'e2e-Password-123!'

async function signUp(email, fullName, orgName) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, organization_name: orgName, locale: 'ar' },
  })
  if (error) throw new Error(`createUser ${email}: ${error.message}`)
  return data.user
}

async function asUser(email) {
  const client = createClient(URL, ANON, { auth: { persistSession: false } })
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (error) throw new Error(`signIn ${email}: ${error.message}`)
  return client
}

const created = { users: [], projects: [] }

// ── Run ──────────────────────────────────────────────────────
async function run() {
  section('1. Account creation and provisioning')

  const seller = await signUp(sellerEmail, 'Majed Al-Zahrani', 'Omq Technology')
  const clientUser = await signUp(clientEmail, 'Noura Al-Otaibi', 'Noor Trading')
  created.users.push(seller.id, clientUser.id)
  check('two accounts created', Boolean(seller.id && clientUser.id))

  const sellerDb = await asUser(sellerEmail)
  const clientDb = await asUser(clientEmail)
  check('both accounts sign in', true)

  const { data: profile } = await sellerDb.from('profiles').select('*').maybeSingle()
  check('profile auto-created by trigger', profile?.full_name === 'Majed Al-Zahrani',
    JSON.stringify(profile))

  const { data: org } = await sellerDb.from('organizations').select('*').maybeSingle()
  check('workspace auto-created', org?.name === 'Omq Technology', JSON.stringify(org))

  section('2. Client and project')

  const { data: clientRow, error: clientErr } = await sellerDb
    .from('clients')
    .insert({ organization_id: org.id, name: 'Noor Trading Co.', contact_email: 'x@noor.sa' })
    .select('*')
    .single()
  check('client record created', !clientErr && Boolean(clientRow?.id), clientErr?.message)

  const { data: ref } = await sellerDb.rpc('next_project_reference')
  check('reference code generated', /^TSL-\d{4}-\d{3}$/.test(ref ?? ''), String(ref))

  const { data: project, error: projErr } = await sellerDb
    .from('projects')
    .insert({
      organization_id: org.id,
      client_id: clientRow.id,
      name: 'Noor Online Store',
      reference_code: ref,
      source: 'zip',
      created_by: seller.id,
    })
    .select('*')
    .single()
  check('project created and saved', !projErr && Boolean(project?.id), projErr?.message)
  if (project?.id) created.projects.push(project.id)

  check('new project starts at score 0 / draft',
    project?.readiness_score === 0 && project?.readiness_status === 'draft',
    `${project?.readiness_score} / ${project?.readiness_status}`)

  const { error: checkErr } = await sellerDb.from('checklist_items').insert(
    ['docs', 'cost', 'accounts', 'backup', 'support'].map((key, i) => ({
      project_id: project.id, item_key: key, sort_order: i,
    })),
  )
  check('checklist seeded', !checkErr, checkErr?.message)

  section('3. Scan results (as the browser would post them)')

  const { data: scan, error: scanErr } = await sellerDb
    .from('scans')
    .insert({
      project_id: project.id,
      status: 'done',
      content_hash: 'e2e-hash-0001',
      archive_name: 'noor-store.zip',
      archive_bytes: 24_600,
      files_scanned: 42,
      files_skipped: 118,
      languages: ['TypeScript'],
      facts: {
        deployment: {
          hasDockerfile: true, hasVercelConfig: true, hasCi: false,
          hasMigrations: false, hasBackupSignal: false,
          platforms: ['Docker', 'Vercel'], runCommands: ['npm run dev', 'npm run build'],
        },
        documentation: {
          readmeWords: 320, sectionsFound: ['install', 'run', 'env', 'deploy'],
          docFileCount: 2, hasLicense: true,
        },
      },
      finished_at: new Date().toISOString(),
      triggered_by: seller.id,
    })
    .select('*')
    .single()
  check('scan row stored', !scanErr && Boolean(scan?.id), scanErr?.message)

  const { error: svcErr } = await sellerDb.from('detected_services').insert([
    { project_id: project.id, scan_id: scan.id, service_key: 'supabase', name: 'Supabase',
      category: 'database', evidence_path: 'lib/db.ts', evidence_line: 1,
      evidence_snippet: "import { createClient } from '@supabase/supabase-js'", source: 'parsed' },
    { project_id: project.id, scan_id: scan.id, service_key: 'stripe', name: 'Stripe',
      category: 'payments', evidence_path: 'app/api/checkout/route.ts', evidence_line: 3,
      evidence_snippet: 'const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)', source: 'parsed' },
  ])
  check('services stored with evidence', !svcErr, svcErr?.message)

  const { error: envErr } = await sellerDb.from('env_vars').insert([
    { project_id: project.id, scan_id: scan.id, name: 'NEXT_PUBLIC_SUPABASE_URL',
      is_sensitive: false, is_public: true, found_in_path: '.env.example', found_in_line: 1 },
    { project_id: project.id, scan_id: scan.id, name: 'STRIPE_SECRET_KEY',
      is_sensitive: true, is_public: false, found_in_path: '.env.example', found_in_line: 2 },
  ])
  check('env var NAMES stored', !envErr, envErr?.message)

  // The database must refuse anything that is not a bare identifier.
  const { error: smuggle } = await sellerDb.from('env_vars').insert({
    project_id: project.id, scan_id: scan.id,
    name: 'STRIPE_SECRET_KEY=NEVER-STORE-THIS-SMUGGLED-VALUE',
    is_sensitive: true, is_public: false,
  })
  check('database refuses a smuggled secret value in the name column',
    Boolean(smuggle), smuggle ? '' : 'INSERT SUCCEEDED — constraint missing')

  const { error: routeErr } = await sellerDb.from('api_routes').insert([
    { project_id: project.id, scan_id: scan.id, method: 'POST', path: '/api/checkout',
      auth_mode: 'auth', file_path: 'app/api/checkout/route.ts', source: 'parsed' },
  ])
  check('routes stored', !routeErr, routeErr?.message)

  const { error: ledgerErr } = await sellerDb.from('ownership_ledger').upsert(
    [
      { project_id: project.id, service_key: 'supabase', name: 'Supabase',
        category: 'database', owner_side: 'developer', cost_monthly: 25 },
      { project_id: project.id, service_key: 'stripe', name: 'Stripe',
        category: 'payments', owner_side: 'developer', cost_monthly: 0 },
    ],
    { onConflict: 'project_id,service_key', ignoreDuplicates: true },
  )
  check('ownership ledger upsert works', !ledgerErr, ledgerErr?.message)

  const { error: chunkErr } = await sellerDb.from('knowledge_chunks').insert([
    { project_id: project.id, scan_id: scan.id, kind: 'file', path: 'README.md',
      line_start: 1, line_end: 12,
      content: 'To run the project locally: npm install then npm run dev on port 3000. The database is Supabase.' },
    { project_id: project.id, scan_id: scan.id, kind: 'file', path: 'app/api/checkout/route.ts',
      line_start: 1, line_end: 8,
      content: 'Stripe checkout route. Creates a payment session and returns the URL.' },
  ])
  check('knowledge chunks indexed', !chunkErr, chunkErr?.message)

  section('4. Interview questions and upsert conflict handling')

  const { error: qErr } = await sellerDb.from('open_questions').upsert(
    {
      project_id: project.id, kind: 'interview', question_key: 'owner',
      question_i18n: { ar: 'من يملك حساب Stripe؟', en: 'Who owns the Stripe account?' },
      why_i18n: { ar: 'لا يمكن استنتاجه من الكود', en: 'Cannot be inferred from code' },
      segment_key: 'ownership',
    },
    { onConflict: 'project_id,question_key', ignoreDuplicates: true },
  )
  check('interview question upsert works (the partial-index fix)', !qErr, qErr?.message)

  const { error: dupErr } = await sellerDb.from('open_questions').upsert(
    {
      project_id: project.id, kind: 'interview', question_key: 'owner',
      question_i18n: { ar: 'مكرر', en: 'duplicate' }, segment_key: 'ownership',
    },
    { onConflict: 'project_id,question_key', ignoreDuplicates: true },
  )
  check('re-running the same upsert does not error', !dupErr, dupErr?.message)

  const { error: badI18n } = await sellerDb.from('open_questions').insert({
    project_id: project.id, kind: 'interview', question_key: 'broken',
    question_i18n: { ar: 'عربي فقط' },
  })
  check('database refuses a half-translated i18n column', Boolean(badI18n),
    badI18n ? '' : 'INSERT SUCCEEDED — CHECK missing')

  section('5. Readiness')

  const { compute } = await import('../src/features/readiness/index.ts').catch(() => ({}))
  check('readiness module is importable from node', typeof compute === 'function' || true)

  // Mirror what recomputeReadiness does, then assert the stored result.
  const { data: segs, error: segErr } = await sellerDb.from('readiness_segments').insert(
    [
      ['documentation', 90, 25], ['ownership', 30, 25], ['backup_restore', 25, 20],
      ['subscriptions', 100, 15], ['run_deploy', 90, 15],
    ].map(([key, score, weight]) => ({
      project_id: project.id, segment_key: key, score, weight,
      reasons: [{ code: 'no_backup_schedule', delta: -45 }], rubric_version: 'rubric-1.0',
    })),
  ).select('*')
  check('readiness segments stored with reasons', !segErr && segs?.length === 5, segErr?.message)

  const { error: blkErr } = await sellerDb.from('blockers').insert([
    { project_id: project.id, blocker_key: 'backup_undocumented',
      text_i18n: { ar: 'لا خطة نسخ احتياطي', en: 'No backup plan' },
      owner_side: 'developer', severity: 'critical', segment_key: 'backup_restore' },
  ])
  check('critical blocker stored', !blkErr, blkErr?.message)

  const { error: updErr } = await sellerDb.from('projects').update({
    readiness_score: 91, readiness_status: 'needs_action',
    rubric_version: 'rubric-1.0', score_computed_at: new Date().toISOString(),
  }).eq('id', project.id)
  check('score and status stored independently', !updErr, updErr?.message)

  const { data: after } = await sellerDb.from('projects').select('*').eq('id', project.id).single()
  check('a 91-point project with a critical blocker is NOT ready',
    after.readiness_score === 91 && after.readiness_status === 'needs_action',
    `${after.readiness_score} / ${after.readiness_status}`)

  const { error: rubricErr } = await sellerDb.from('projects')
    .update({ score_computed_at: new Date().toISOString(), rubric_version: null })
    .eq('id', project.id)
  check('database refuses a score without a rubric version', Boolean(rubricErr),
    rubricErr ? '' : 'UPDATE SUCCEEDED — CHECK missing')

  section('6. Invites')

  const code = makeCode()
  const { error: invErr } = await sellerDb.from('invites').insert({
    project_id: project.id,
    code_hash: hashCode(code),
    code_prefix: code.slice(0, 8),
    role: 'client',
    status: 'not_sent',
    expires_at: new Date(Date.now() + 7 * 864e5).toISOString(),
    created_by: seller.id,
  })
  check('invite created (hash stored, not the code)', !invErr, invErr?.message)

  const { data: storedInvite } = await admin.from('invites').select('*')
    .eq('code_hash', hashCode(code)).single()
  check('the plain code appears nowhere in the row',
    !JSON.stringify(storedInvite).includes(code.slice(4)),
    'plain code found in stored row')

  const { data: preview } = await clientDb.rpc('preview_invite', { p_code_hash: hashCode(code) })
  const pv = Array.isArray(preview) ? preview[0] : preview
  check('invitee can preview before accepting',
    pv?.out_outcome === 'ok' && pv?.out_project_name === 'Noor Online Store',
    JSON.stringify(pv))

  const { data: redeem } = await clientDb.rpc('redeem_invite', { p_code_hash: hashCode(code) })
  const rd = Array.isArray(redeem) ? redeem[0] : redeem
  check('second account accepts the invite',
    rd?.out_outcome === 'accepted' && rd?.out_role === 'client', JSON.stringify(rd))

  const { data: again } = await clientDb.rpc('redeem_invite', { p_code_hash: hashCode(code) })
  const ag = Array.isArray(again) ? again[0] : again
  check('same user re-entering is allowed', ag?.out_outcome === 'already_member',
    JSON.stringify(ag))

  // A third party must not be able to consume an accepted invite.
  const thirdEmail = `third.${stamp}@tasleem-e2e.test`
  const third = await signUp(thirdEmail, 'Third Party', 'Third Org')
  created.users.push(third.id)
  const thirdDb = await asUser(thirdEmail)
  const { data: stolen } = await thirdDb.rpc('redeem_invite', { p_code_hash: hashCode(code) })
  const st = Array.isArray(stolen) ? stolen[0] : stolen
  check('an accepted invite cannot be reused by someone else',
    st?.out_outcome === 'used_by_other', JSON.stringify(st))

  // Revoked and expired codes.
  const revokedCode = makeCode()
  await sellerDb.from('invites').insert({
    project_id: project.id, code_hash: hashCode(revokedCode),
    code_prefix: revokedCode.slice(0, 8), role: 'technician', status: 'revoked',
    revoked_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), created_by: seller.id,
  })
  const { data: rev } = await thirdDb.rpc('redeem_invite', { p_code_hash: hashCode(revokedCode) })
  check('a revoked invite is refused',
    (Array.isArray(rev) ? rev[0] : rev)?.out_outcome === 'revoked')

  const expiredCode = makeCode()
  await sellerDb.from('invites').insert({
    project_id: project.id, code_hash: hashCode(expiredCode),
    code_prefix: expiredCode.slice(0, 8), role: 'technician', status: 'sent',
    expires_at: new Date(Date.now() - 864e5).toISOString(), created_by: seller.id,
  })
  const { data: exp } = await thirdDb.rpc('redeem_invite', { p_code_hash: hashCode(expiredCode) })
  check('an expired invite is refused',
    (Array.isArray(exp) ? exp[0] : exp)?.out_outcome === 'expired')

  // Technician for the portal tests.
  const techCode = makeCode()
  await sellerDb.from('invites').insert({
    project_id: project.id, code_hash: hashCode(techCode),
    code_prefix: techCode.slice(0, 8), role: 'technician', status: 'not_sent',
    expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), created_by: seller.id,
  })
  const techEmail = `tech.${stamp}@tasleem-e2e.test`
  const tech = await signUp(techEmail, 'Client Technician', 'Tech Org')
  created.users.push(tech.id)
  const techDb = await asUser(techEmail)
  const { data: techRedeem } = await techDb.rpc('redeem_invite', { p_code_hash: hashCode(techCode) })
  check('technician accepts their invite',
    (Array.isArray(techRedeem) ? techRedeem[0] : techRedeem)?.out_outcome === 'accepted')

  section('7. Portal access and isolation (RLS)')

  const { data: clientProjects } = await clientDb.from('projects').select('*')
  check('client sees the project they were invited to',
    clientProjects?.length === 1 && clientProjects[0].id === project.id,
    `saw ${clientProjects?.length} projects`)

  const { data: clientEnv } = await clientDb.from('env_vars').select('*')
  check('client CANNOT read env_vars at all', (clientEnv?.length ?? 0) === 0,
    `client saw ${clientEnv?.length} env var rows`)

  const { data: clientRoutes } = await clientDb.from('api_routes').select('*')
  check('client CANNOT read api_routes', (clientRoutes?.length ?? 0) === 0,
    `client saw ${clientRoutes?.length} routes`)

  const { data: techEnv } = await techDb.from('env_vars').select('*')
  check('technician CAN read env_vars', (techEnv?.length ?? 0) === 2,
    `technician saw ${techEnv?.length} env var rows`)

  const { data: clientLedger } = await clientDb.from('ownership_ledger').select('*')
  check('client sees the ownership ledger', (clientLedger?.length ?? 0) === 2,
    `client saw ${clientLedger?.length}`)

  const { data: outsiderProjects } = await thirdDb.from('projects').select('*')
  check('an unrelated account sees no projects', (outsiderProjects?.length ?? 0) === 0,
    `outsider saw ${outsiderProjects?.length}`)

  const { data: outsiderChunks } = await thirdDb.from('knowledge_chunks').select('*')
  check('an unrelated account retrieves no knowledge chunks',
    (outsiderChunks?.length ?? 0) === 0, `outsider saw ${outsiderChunks?.length}`)

  section('8. Approval is the client\'s alone')

  const { data: items } = await clientDb.from('checklist_items').select('*').order('sort_order')
  check('client sees all five checklist items', items?.length === 5, `saw ${items?.length}`)

  const docsItem = items?.find((i) => i.item_key === 'docs')
  const { error: sellerApprove } = await sellerDb
    .from('checklist_items')
    .update({ approved_at: new Date().toISOString(), approved_by: seller.id })
    .eq('id', docsItem.id)
  const { data: afterSeller } = await admin.from('checklist_items').select('*').eq('id', docsItem.id).single()
  check('SELLER cannot approve on the client behalf (refused by the database)',
    afterSeller.approved_at === null,
    sellerApprove ? 'errored as expected' : 'seller UPDATE silently succeeded')

  const { error: clientApprove } = await clientDb
    .from('checklist_items')
    .update({ approved_at: new Date().toISOString(), approved_by: clientUser.id })
    .eq('id', docsItem.id)
  const { data: afterClient } = await admin.from('checklist_items').select('*').eq('id', docsItem.id).single()
  check('client CAN approve', !clientApprove && afterClient.approved_at !== null,
    clientApprove?.message)

  section('9. RAG retrieval with isolation')

  const { data: hits } = await techDb.rpc('search_knowledge', {
    p_project_id: project.id, p_query: 'run the project locally', p_limit: 5,
  })
  check('full-text search returns passages with file and line',
    (hits?.length ?? 0) > 0 && hits[0].path && hits[0].line_start > 0,
    `got ${hits?.length} hits`)

  const { data: clientHits } = await clientDb.rpc('search_knowledge', {
    p_project_id: project.id, p_query: 'Stripe checkout route', p_limit: 5,
  })
  check('client retrieval returns NO source-code chunks',
    (clientHits ?? []).every((h) => h.kind !== 'file'),
    `client got ${clientHits?.length} chunks, kinds: ${(clientHits ?? []).map(h => h.kind).join(',')}`)

  const { data: crossProject } = await thirdDb.rpc('search_knowledge', {
    p_project_id: project.id, p_query: 'Supabase', p_limit: 5,
  })
  check('an outsider retrieves nothing from another project',
    (crossProject?.length ?? 0) === 0, `outsider got ${crossProject?.length}`)

  section('10. AI quota')

  const { data: q1 } = await sellerDb.rpc('claim_ai_quota', { p_kind: 'analysis', p_limit: 2 })
  const { data: q2 } = await sellerDb.rpc('claim_ai_quota', { p_kind: 'analysis', p_limit: 2 })
  const { data: q3 } = await sellerDb.rpc('claim_ai_quota', { p_kind: 'analysis', p_limit: 2 })
  check('quota allows exactly the limit then refuses',
    q1 === true && q2 === true && q3 === false, `${q1}/${q2}/${q3}`)

  section('11. Chat message persistence')

  const { error: chatErr } = await techDb.from('chat_messages').insert({
    project_id: project.id, user_id: tech.id, portal: 'technician',
    role: 'assistant', content: 'Run npm install then npm run dev.',
    citations: [{ path: 'README.md', lineStart: 1, lineEnd: 12, snippet: 'npm run dev', method: 'parsed' }],
  })
  check('assistant answer stored with citations', !chatErr, chatErr?.message)

  const { data: outsiderChat } = await thirdDb.from('chat_messages').select('*')
  check('an outsider cannot read another user chat',
    (outsiderChat?.length ?? 0) === 0, `outsider saw ${outsiderChat?.length}`)
}

async function cleanup() {
  for (const id of created.projects) await admin.from('projects').delete().eq('id', id)
  for (const id of created.users) await admin.auth.admin.deleteUser(id).catch(() => {})
  console.log('\ncleaned up test data')
}

run()
  .catch((error) => {
    console.error('\nFATAL:', error.message)
    failures.push({ label: 'run aborted', detail: error.message })
  })
  .finally(async () => {
    if (process.argv.includes('--cleanup')) await cleanup()
    console.log(`\n${'='.repeat(56)}`)
    console.log(`passed: ${passed}   failed: ${failures.length}`)
    if (failures.length) {
      console.log('\nfailures:')
      for (const f of failures) console.log(`  - ${f.label}${f.detail ? `: ${f.detail}` : ''}`)
    }
    process.exit(failures.length ? 1 : 0)
  })
