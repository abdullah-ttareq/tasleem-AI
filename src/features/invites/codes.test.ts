import { describe, expect, it } from 'vitest'
import {
  generateInviteCode,
  hashCode,
  inviteUrl,
  isWellFormedCode,
  normalizeCode,
} from './codes'

describe('generateInviteCode', () => {
  const samples = Array.from({ length: 500 }, () => generateInviteCode())

  it('produces well-formed codes', () => {
    for (const sample of samples) {
      expect(isWellFormedCode(sample.code)).toBe(true)
      expect(sample.code.startsWith(sample.prefix)).toBe(true)
    }
  })

  it('does not repeat across 500 draws', () => {
    expect(new Set(samples.map((s) => s.code)).size).toBe(samples.length)
  })

  it('avoids visually ambiguous characters', () => {
    for (const sample of samples) {
      expect(sample.code.slice(4)).not.toMatch(/[O0I1]/)
    }
  })
})

describe('normalizeCode', () => {
  it('ignores case and whitespace', () => {
    expect(normalizeCode('  tsl-k7m2-9f3t ')).toBe('TSL-K7M2-9F3T')
  })
})

describe('isWellFormedCode', () => {
  it.each(['TSL-K7M2-9F3T', 'tsl-k7m2-9f3t'])('accepts %s', (code) => {
    expect(isWellFormedCode(code)).toBe(true)
  })

  it.each(['', 'TSL-K7M2', 'ABC-K7M2-9F3T', 'TSL-K7M-9F3T', "TSL-K7M2-9F3T'; drop table"])(
    'rejects %s',
    (code) => {
      expect(isWellFormedCode(code)).toBe(false)
    },
  )
})

describe('hashCode', () => {
  const pepper = 'test-pepper-value'

  it('is stable for the same input', () => {
    expect(hashCode('TSL-K7M2-9F3T', pepper)).toBe(hashCode('TSL-K7M2-9F3T', pepper))
  })

  it('ignores case and whitespace, matching normalizeCode', () => {
    expect(hashCode(' tsl-k7m2-9f3t ', pepper)).toBe(hashCode('TSL-K7M2-9F3T', pepper))
  })

  it('changes completely with a different pepper', () => {
    expect(hashCode('TSL-K7M2-9F3T', 'other')).not.toBe(hashCode('TSL-K7M2-9F3T', pepper))
  })

  it('never contains the code itself', () => {
    const hash = hashCode('TSL-K7M2-9F3T', pepper)
    expect(hash).not.toContain('K7M2')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('inviteUrl', () => {
  it('builds on the configured origin and locale', () => {
    expect(inviteUrl('TSL-K7M2-9F3T', 'ar', 'https://tasleem.example')).toBe(
      'https://tasleem.example/ar/invite/TSL-K7M2-9F3T',
    )
  })

  it('tolerates a trailing slash in the configured origin', () => {
    expect(inviteUrl('TSL-K7M2-9F3T', 'en', 'https://tasleem.example/')).toBe(
      'https://tasleem.example/en/invite/TSL-K7M2-9F3T',
    )
  })
})
