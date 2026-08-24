import { describe, expect, it } from 'vitest'
import { buildChunks, extractFacts, fingerprint } from './pipeline'
import type { ScanCounters, ScanFile } from './types'

const counters: ScanCounters = {
  entriesSeen: 0,
  filesRead: 0,
  filesSkipped: 0,
  bytesInflated: 0,
  skippedByReason: {},
}

function file(path: string, text: string, isEnvTemplate = false): ScanFile {
  return { path, text, bytes: text.length, isEnvTemplate }
}

/** A small but realistic Next.js + Supabase + Stripe project. */
const project: ScanFile[] = [
  file(
    'package.json',
    JSON.stringify(
      {
        name: 'noor-store',
        engines: { node: '>=20' },
        scripts: { dev: 'next dev', build: 'next build', start: 'next start' },
        dependencies: {
          next: '14.2.3',
          react: '18.3.1',
          '@supabase/supabase-js': '2.45.0',
          stripe: '16.2.0',
          resend: '3.5.0',
        },
        devDependencies: { typescript: '5.4.5', tailwindcss: '3.4.1' },
      },
      null,
      2,
    ),
  ),
  file(
    '.env.example',
    [
      'NEXT_PUBLIC_SUPABASE_URL=https://real-project.supabase.co',
      'SUPABASE_SERVICE_ROLE_KEY=NEVER-STORE-THIS-TOKEN-VALUE',
      'STRIPE_SECRET_KEY=NEVERSTORE_51RealSecretValue',
      'OPENAI_MODEL=gpt-4o-mini',
    ].join('\n'),
    true,
  ),
  file(
    'lib/supabase/server.ts',
    [
      "import { createServerClient } from '@supabase/ssr'",
      '',
      'export const createClient = () =>',
      '  createServerClient(',
      '    process.env.NEXT_PUBLIC_SUPABASE_URL!,',
      '    process.env.SUPABASE_SERVICE_ROLE_KEY!,',
      '  )',
    ].join('\n'),
  ),
  file(
    'app/api/checkout/route.ts',
    [
      "import Stripe from 'stripe'",
      '',
      'const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)',
      '',
      'export async function POST(request: Request) {',
      '  const user = await getUser()',
      '  return Response.json({ ok: true })',
      '}',
    ].join('\n'),
  ),
  file(
    'app/api/webhooks/stripe/route.ts',
    [
      'export async function POST(req: Request) {',
      '  const event = stripe.webhooks.constructEvent(body, signature, secret)',
      '  return new Response(null, { status: 200 })',
      '}',
    ].join('\n'),
  ),
  file(
    'lib/mail.ts',
    ["import { Resend } from 'resend'", 'const resend = new Resend(process.env.RESEND_API_KEY)'].join(
      '\n',
    ),
  ),
  file('vercel.json', '{ "framework": "nextjs" }'),
  file('Dockerfile', 'FROM node:20-alpine\nWORKDIR /app\nRUN npm ci\nCMD ["npm", "start"]'),
  file(
    'README.md',
    [
      '# Noor Store',
      '## Installation',
      'Run npm install then npm run dev.',
      '## Environment variables',
      'Copy .env.example to .env.local.',
      '## Deployment',
      'Pushes to main deploy to Vercel automatically.',
    ].join('\n'),
  ),
]

describe('extractFacts', () => {
  const facts = extractFacts(project, counters)

  it('identifies the stack from the manifest', () => {
    expect(facts.manifest.frameworks).toEqual(
      expect.arrayContaining(['Next.js', 'React', 'TypeScript', 'Tailwind CSS']),
    )
    expect(facts.manifest.packageManagers).toContain('npm')
    expect(facts.manifest.runtimeVersions.node).toBe('>=20')
    expect(facts.manifest.scripts.dev).toBe('next dev')
    expect(facts.manifest.languages).toContain('TypeScript')
  })

  it('finds each external service with a file and a line', () => {
    const keys = facts.services.map((s) => s.serviceKey)
    expect(keys).toEqual(expect.arrayContaining(['supabase', 'stripe', 'resend', 'vercel']))

    const stripe = facts.services.find((s) => s.serviceKey === 'stripe')
    expect(stripe?.evidencePath).toBeTruthy()
    expect(stripe?.evidenceLine).toBeGreaterThan(0)
    expect(stripe?.source).toBe('parsed')
  })

  it('never emits a service without evidence coordinates', () => {
    for (const service of facts.services) {
      expect(service.evidencePath).toBeTruthy()
      expect(service.evidenceLine).toBeGreaterThan(0)
    }
  })

  it('collects env var names from the template and from code', () => {
    const names = facts.envVars.map((v) => v.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'NEXT_PUBLIC_SUPABASE_URL',
        'SUPABASE_SERVICE_ROLE_KEY',
        'STRIPE_SECRET_KEY',
        'RESEND_API_KEY',
      ]),
    )
  })

  it('classifies sensitivity correctly', () => {
    const byName = new Map(facts.envVars.map((v) => [v.name, v]))
    expect(byName.get('SUPABASE_SERVICE_ROLE_KEY')?.isSensitive).toBe(true)
    expect(byName.get('NEXT_PUBLIC_SUPABASE_URL')?.isPublic).toBe(true)
    expect(byName.get('NEXT_PUBLIC_SUPABASE_URL')?.isSensitive).toBe(false)
    expect(byName.get('OPENAI_MODEL')?.isSensitive).toBe(false)
  })

  it('carries no secret value anywhere in the facts — ADR-0001', () => {
    const serialized = JSON.stringify(facts)
    expect(serialized).not.toContain('NEVERSTORE_51RealSecretValue')
    expect(serialized).not.toContain('LEAKED')
    expect(serialized).not.toContain('real-project.supabase.co')
  })

  it('discovers API routes with their auth mode', () => {
    const paths = facts.routes.map((r) => r.path)
    expect(paths).toContain('/api/checkout')
    expect(paths).toContain('/api/webhooks/stripe')

    expect(facts.routes.find((r) => r.path === '/api/checkout')?.method).toBe('POST')
    expect(facts.routes.find((r) => r.path === '/api/webhooks/stripe')?.authMode).toBe('signed')
  })

  it('reads deployment signals and notices the missing backup plan', () => {
    expect(facts.deployment.hasDockerfile).toBe(true)
    expect(facts.deployment.hasVercelConfig).toBe(true)
    expect(facts.deployment.platforms).toEqual(expect.arrayContaining(['Docker', 'Vercel']))
    expect(facts.deployment.hasBackupSignal).toBe(false)
  })

  it('reads the README and records which sections exist', () => {
    expect(facts.documentation.readmePath).toBe('README.md')
    expect(facts.documentation.sectionsFound).toEqual(
      expect.arrayContaining(['install', 'env', 'deploy']),
    )
    expect(facts.documentation.sectionsFound).not.toContain('backup')
  })

  it('produces a stable hash for identical input', () => {
    const again = extractFacts(project, counters)
    expect(again.contentHash).toBe(facts.contentHash)
  })

  it('produces a different hash when a service is added', () => {
    const changed = extractFacts(
      [...project, file('lib/ai.ts', "import OpenAI from 'openai'")],
      counters,
    )
    expect(changed.contentHash).not.toBe(facts.contentHash)
  })
})

describe('buildChunks', () => {
  const chunks = buildChunks(project)

  it('produces citable chunks with line ranges', () => {
    expect(chunks.length).toBeGreaterThan(0)
    for (const chunk of chunks) {
      expect(chunk.path).toBeTruthy()
      expect(chunk.lineStart).toBeGreaterThan(0)
      expect(chunk.lineEnd).toBeGreaterThanOrEqual(chunk.lineStart)
    }
  })

  it('never indexes an env template', () => {
    expect(chunks.some((c) => c.path === '.env.example')).toBe(false)
  })

  it('puts the README first so retrieval favours prose', () => {
    expect(chunks[0]?.path).toBe('README.md')
  })
})

describe('fingerprint', () => {
  it('is stable and order sensitive', () => {
    expect(fingerprint('abc')).toBe(fingerprint('abc'))
    expect(fingerprint('abc')).not.toBe(fingerprint('cba'))
  })
})
