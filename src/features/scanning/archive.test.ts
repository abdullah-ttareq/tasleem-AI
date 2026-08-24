import { describe, expect, it } from 'vitest'
import { zipSync, strToU8, unzipSync } from 'fflate'
import { decideEntry, normalizePath } from './guards'
import { LIMITS } from './limits'
import { extractFacts } from './pipeline'
import { compute } from '@/features/readiness'
import type { ScanCounters, ScanFile } from './types'

/**
 * Integration test for the archive path.
 *
 * Builds real ZIP files in memory and pushes them through the same entry
 * decisions and extractors the worker uses. The worker itself is a thin
 * shell around these, so this covers the behaviour that matters without
 * needing a browser.
 */

type Entry = Record<string, Uint8Array>

function buildZip(files: Record<string, string>): Uint8Array {
  const entries: Entry = {}
  for (const [path, content] of Object.entries(files)) {
    entries[path] = strToU8(content)
  }
  return zipSync(entries)
}

/** The worker's read loop, minus the postMessage plumbing. */
function readArchive(zipped: Uint8Array) {
  const entries = unzipSync(zipped)
  const counters: ScanCounters = {
    entriesSeen: 0,
    filesRead: 0,
    filesSkipped: 0,
    bytesInflated: 0,
    skippedByReason: {},
  }
  const files: ScanFile[] = []
  const decoder = new TextDecoder('utf-8', { fatal: false })

  for (const [rawPath, bytes] of Object.entries(entries)) {
    counters.entriesSeen += 1
    if (rawPath.endsWith('/') || bytes.byteLength === 0) continue
    counters.bytesInflated += bytes.byteLength

    const decision = decideEntry(rawPath, bytes.byteLength)
    if (!decision.include) {
      counters.filesSkipped += 1
      counters.skippedByReason[decision.reason] =
        (counters.skippedByReason[decision.reason] ?? 0) + 1
      continue
    }

    files.push({
      path: normalizePath(rawPath),
      text: decoder.decode(bytes),
      bytes: bytes.byteLength,
      isEnvTemplate: decision.isEnvTemplate,
    })
    counters.filesRead += 1
  }

  return { files, counters }
}

const realProject = {
  'noor-store/package.json': JSON.stringify({
    name: 'noor-store',
    scripts: { dev: 'next dev', build: 'next build' },
    dependencies: { next: '14.2.3', '@supabase/supabase-js': '2.45.0', stripe: '16.2.0' },
  }),
  'noor-store/README.md': '# Noor\n## Installation\nnpm install\n## Deployment\nVercel.',
  'noor-store/.env.example': 'NEXT_PUBLIC_SUPABASE_URL=https://x.supabase.co\nSTRIPE_SECRET_KEY=NEVER-STORE-THIS-VALUE',
  'noor-store/.env': 'STRIPE_SECRET_KEY=NEVERSTORE_ACTUALLY_LEAKED_SECRET',
  'noor-store/lib/db.ts': "import { createClient } from '@supabase/supabase-js'",
  'noor-store/app/api/checkout/route.ts':
    "import Stripe from 'stripe'\nexport async function POST() { return Response.json({}) }",
  'noor-store/vercel.json': '{}',
  'noor-store/node_modules/react/index.js': 'module.exports = {}',
  'noor-store/.git/config': '[core]',
  'noor-store/public/logo.png': 'PNGDATA',
  'noor-store/dist/bundle.js': 'compiled output',
}

describe('archive scan — a realistic project', () => {
  const { files, counters } = readArchive(buildZip(realProject))
  const facts = extractFacts(files, counters)

  it('reads the source files', () => {
    const paths = files.map((file) => file.path)
    expect(paths).toContain('noor-store/package.json')
    expect(paths).toContain('noor-store/lib/db.ts')
    expect(paths).toContain('noor-store/app/api/checkout/route.ts')
  })

  it('never opens the real .env', () => {
    expect(files.some((file) => file.path.endsWith('.env'))).toBe(false)
    expect(counters.skippedByReason.secret_file).toBeGreaterThanOrEqual(1)
  })

  it('reads .env.example for names only', () => {
    const template = files.find((file) => file.path.endsWith('.env.example'))
    expect(template?.isEnvTemplate).toBe(true)
    expect(facts.envVars.map((v) => v.name)).toContain('STRIPE_SECRET_KEY')
  })

  it('skips dependencies, VCS and build output', () => {
    const paths = files.map((file) => file.path)
    expect(paths.some((path) => path.includes('node_modules'))).toBe(false)
    expect(paths.some((path) => path.includes('.git/'))).toBe(false)
    expect(paths.some((path) => path.includes('/dist/'))).toBe(false)
  })

  it('rejects binaries', () => {
    expect(files.some((file) => file.path.endsWith('.png'))).toBe(false)
  })

  it('detects the real services with evidence', () => {
    const keys = facts.services.map((service) => service.serviceKey)
    expect(keys).toEqual(expect.arrayContaining(['supabase', 'stripe', 'vercel']))
  })

  it('leaks no secret value into the facts', () => {
    const serialized = JSON.stringify(facts)
    expect(serialized).not.toContain('ACTUALLY_LEAKED_SECRET')
    expect(serialized).not.toContain('NEVER-STORE-THIS-VALUE')
  })

  it('feeds a readiness score that is not "ready"', () => {
    const result = compute({
      hasScan: true,
      documentation: {
        readmeWords: facts.documentation.readmeWords,
        sectionsFound: facts.documentation.sectionsFound,
        docFileCount: facts.documentation.docFiles.length,
        hasLicense: facts.documentation.hasLicense,
      },
      services: { total: facts.services.length },
      ownership: {
        entries: [],
        unrecordedServiceKeys: facts.services.map((service) => service.serviceKey),
      },
      subscriptions: { withCost: 0, total: 0 },
      deployment: {
        hasRunCommands: facts.deployment.runCommands.length > 0,
        hasDeployTarget: facts.deployment.hasVercelConfig,
        hasCi: facts.deployment.hasCi,
        hasMigrations: facts.deployment.hasMigrations,
        hasBackupSignal: facts.deployment.hasBackupSignal,
      },
      questions: { pendingBySegment: {}, pendingTotal: 0 },
    })

    // No backup plan and no recorded owners: both are critical.
    expect(result.status).toBe('needs_action')
    expect(result.notReadyBecause).toContain('critical:backup_undocumented')
    expect(result.notReadyBecause).toContain('critical:owner_unknown')
  })
})

describe('archive scan — hostile archives', () => {
  it('refuses path traversal entries', () => {
    const { files, counters } = readArchive(
      buildZip({
        'good.ts': 'const a = 1',
        '../../../etc/passwd': 'root:x:0:0',
        '../escape.ts': 'const b = 2',
      }),
    )

    expect(files.map((file) => file.path)).toEqual(['good.ts'])
    expect(counters.skippedByReason.path_traversal).toBe(2)
  })

  it('refuses an entry with a windows drive letter', () => {
    const { files } = readArchive(
      buildZip({ 'C:/Windows/System32/evil.ts': 'x', 'ok.ts': 'const a = 1' }),
    )
    expect(files.map((file) => file.path)).toEqual(['ok.ts'])
  })

  it('refuses an oversized single file', () => {
    const { files, counters } = readArchive(
      buildZip({
        'huge.ts': 'x'.repeat(LIMITS.maxFileBytes + 1000),
        'small.ts': 'const a = 1',
      }),
    )

    expect(files.map((file) => file.path)).toEqual(['small.ts'])
    expect(counters.skippedByReason.too_large).toBe(1)
  })

  it('inflates a highly compressible archive far beyond its packed size', () => {
    // A zip bomb's signature: tiny compressed, enormous inflated. The
    // worker trips maxInflationRatio on exactly this shape.
    const bomb = buildZip({ 'bomb.txt': 'A'.repeat(5_000_000) })
    const { counters } = readArchive(bomb)

    const ratio = counters.bytesInflated / bomb.byteLength
    expect(ratio).toBeGreaterThan(LIMITS.maxInflationRatio)
  })

  it('refuses executables and libraries', () => {
    const { files } = readArchive(
      buildZip({
        'app.exe': 'MZ',
        'lib.so': 'ELF',
        'payload.wasm': '\0asm',
        'index.ts': 'const a = 1',
      }),
    )
    expect(files.map((file) => file.path)).toEqual(['index.ts'])
  })

  it('never executes anything it reads', () => {
    // The scanner only ever decodes bytes to text and runs regexes over
    // them. This asserts the file lands as inert text.
    const { files } = readArchive(
      buildZip({ 'evil.ts': 'process.exit(1); globalThis.PWNED = true' }),
    )
    expect(files[0]?.text).toContain('process.exit(1)')
    expect((globalThis as Record<string, unknown>).PWNED).toBeUndefined()
  })
})
