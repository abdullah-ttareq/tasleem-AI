import { describe, expect, it } from 'vitest'
import {
  decideEntry,
  extractEnvNames,
  isEnvTemplate,
  isInSkippedDirectory,
  isPathSafe,
  isSecretFile,
  isTextCandidate,
  normalizePath,
} from './guards'

describe('isPathSafe — Zip Slip', () => {
  it.each([
    'src/index.ts',
    'a/b/c/file.json',
    'README.md',
    'deep/..dotdot-prefixed/file.ts', // a name starting with .. is not a traversal
  ])('accepts %s', (path) => {
    expect(isPathSafe(path)).toBe(true)
  })

  it.each([
    ['parent escape', '../../../etc/passwd'],
    ['nested escape', 'src/../../secret.txt'],
    ['windows escape', '..\\..\\windows\\system32'],
    ['absolute posix', '/etc/passwd'],
    ['windows drive', 'C:/Windows/System32/config'],
    ['UNC path', '//server/share/file'],
    ['null byte', 'src/index.ts\0.png'],
    ['empty', ''],
  ])('rejects %s', (_label, path) => {
    expect(isPathSafe(path)).toBe(false)
  })

  it('rejects an over-long path', () => {
    expect(isPathSafe(`${'a/'.repeat(300)}file.ts`)).toBe(false)
  })
})

describe('normalizePath', () => {
  it('folds separators and duplicate slashes', () => {
    expect(normalizePath('src\\lib\\\\index.ts')).toBe('src/lib/index.ts')
    expect(normalizePath('./src/index.ts')).toBe('src/index.ts')
  })
})

describe('isSecretFile — ADR-0001', () => {
  it.each([
    '.env',
    'app/.env',
    '.env.local',
    '.env.production',
    'config/.env.production.local',
    'certs/server.pem',
    'keys/private.key',
    'id_rsa',
    'credentials.json',
    'secrets.yaml',
    '.npmrc',
  ])('never reads %s', (path) => {
    expect(isSecretFile(path)).toBe(true)
  })

  it.each(['.env.example', '.env.sample', '.env.template', 'env.example'])(
    'treats %s as a readable template, not a secret',
    (path) => {
      expect(isEnvTemplate(path)).toBe(true)
      expect(decideEntry(path, 200)).toEqual({ include: true, isEnvTemplate: true })
    },
  )
})

describe('isInSkippedDirectory', () => {
  it.each([
    'node_modules/react/index.js',
    'app/node_modules/x/y.js',
    '.git/objects/ab/cdef',
    '.next/static/chunk.js',
    '__pycache__/mod.pyc',
    '.venv/lib/site-packages/x.py',
  ])('skips %s', (path) => {
    expect(isInSkippedDirectory(path)).toBe(true)
  })

  it.each([
    'dist/main.js',
    'my-project/dist/main.js',
    'my-project/coverage/lcov.info',
  ])('skips build output near the root: %s', (path) => {
    expect(isInSkippedDirectory(path)).toBe(true)
  })

  it.each([
    'src/lib/build/helper.ts',
    'app/features/dist/index.ts',
    'packages/core/src/out/format.ts',
  ])('keeps a deep directory that merely shares the name: %s', (path) => {
    expect(isInSkippedDirectory(path)).toBe(false)
  })
})

describe('isTextCandidate', () => {
  it.each(['src/a.ts', 'package.json', 'Dockerfile', 'README.md', 'requirements.txt'])(
    'reads %s',
    (path) => {
      expect(isTextCandidate(path)).toBe(true)
    },
  )

  it.each(['logo.png', 'app.exe', 'lib.so', 'font.woff2'])('skips %s', (path) => {
    expect(isTextCandidate(path)).toBe(false)
  })
})

describe('decideEntry', () => {
  it('rejects binaries before size is considered', () => {
    expect(decideEntry('assets/logo.png', 10)).toEqual({
      include: false,
      reason: 'blocked_extension',
    })
  })

  it('rejects a traversal path even when it looks like source', () => {
    expect(decideEntry('../../evil.ts', 100)).toEqual({
      include: false,
      reason: 'path_traversal',
    })
  })

  it('rejects a real .env even though it is text', () => {
    expect(decideEntry('.env', 100)).toEqual({ include: false, reason: 'secret_file' })
  })

  it('rejects a file above the per-file cap', () => {
    expect(decideEntry('src/huge.ts', 5 * 1024 * 1024)).toEqual({
      include: false,
      reason: 'too_large',
    })
  })

  it('accepts ordinary source', () => {
    expect(decideEntry('src/app/page.tsx', 4000)).toEqual({
      include: true,
      isEnvTemplate: false,
    })
  })
})

describe('extractEnvNames — names only, never values', () => {
  const template = [
    '# Supabase',
    'NEXT_PUBLIC_SUPABASE_URL=https://abcdefg.supabase.co',
    'SUPABASE_SERVICE_ROLE_KEY=NEVER-STORE-THIS-TOKEN-VALUE',
    '',
    'export STRIPE_SECRET_KEY=NEVER-STORE-THIS-TEMPLATE-VALUE',
    'not a var line',
    'lowercase_ok=1',
  ].join('\n')

  const found = extractEnvNames(template)

  it('collects every variable name with its line', () => {
    expect(found).toEqual([
      { name: 'NEXT_PUBLIC_SUPABASE_URL', line: 2 },
      { name: 'SUPABASE_SERVICE_ROLE_KEY', line: 3 },
      { name: 'STRIPE_SECRET_KEY', line: 5 },
      { name: 'lowercase_ok', line: 7 },
    ])
  })

  it('carries no value fragment anywhere in the result', () => {
    const serialized = JSON.stringify(found)
    expect(serialized).not.toContain('NEVER-STORE')
    expect(serialized).not.toContain('TOKEN-VALUE')
    expect(serialized).not.toContain('supabase.co')
    expect(serialized).not.toContain('=')
  })
})
