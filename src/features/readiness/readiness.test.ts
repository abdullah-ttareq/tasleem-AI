import { describe, expect, it } from 'vitest'
import { compute, emptyInput, READY_THRESHOLD, RUBRIC_VERSION, WEIGHTS } from './index'
import type { ReadinessInput } from './rubric'

/** A project that has done everything right. */
function perfect(): ReadinessInput {
  return {
    hasScan: true,
    documentation: {
      readmeWords: 800,
      sectionsFound: ['install', 'run', 'env', 'deploy', 'backup', 'architecture'],
      docFileCount: 4,
      hasLicense: true,
    },
    services: { total: 4 },
    ownership: {
      entries: [
        { serviceKey: 'supabase', ownerSide: 'client', transferred: true },
        { serviceKey: 'stripe', ownerSide: 'client', transferred: true },
        { serviceKey: 'resend', ownerSide: 'client', transferred: true },
        { serviceKey: 'vercel', ownerSide: 'client', transferred: true },
      ],
      unrecordedServiceKeys: [],
    },
    subscriptions: { withCost: 4, total: 4 },
    deployment: {
      hasRunCommands: true,
      hasDeployTarget: true,
      hasCi: true,
      hasMigrations: true,
      hasBackupSignal: true,
    },
    questions: { pendingBySegment: {}, pendingTotal: 0 },
  }
}

describe('weights', () => {
  it('sum to exactly 100', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100)
  })
})

describe('compute — boundaries', () => {
  it('scores a perfect project 100 and marks it ready', () => {
    const result = compute(perfect())
    expect(result.score).toBe(100)
    expect(result.status).toBe('ready')
    expect(result.notReadyBecause).toEqual([])
    expect(result.rubricVersion).toBe(RUBRIC_VERSION)
  })

  it('scores an unscanned project 0 and marks it draft', () => {
    const result = compute(emptyInput())
    expect(result.score).toBe(0)
    expect(result.status).toBe('draft')
    expect(result.notReadyBecause).toContain('no_scan')
  })

  it('never leaves the 0..100 range', () => {
    const battered: ReadinessInput = {
      ...emptyInput(),
      hasScan: true,
      services: { total: 20 },
      ownership: { entries: [], unrecordedServiceKeys: Array(20).fill('x') },
      questions: {
        pendingBySegment: {
          documentation: 10,
          ownership: 10,
          backup_restore: 10,
          subscriptions: 10,
          run_deploy: 10,
        },
        pendingTotal: 50,
      },
    }
    const result = compute(battered)
    expect(result.score).toBeGreaterThanOrEqual(0)
    expect(result.score).toBeLessThanOrEqual(100)
    for (const segment of result.segments) {
      expect(segment.score).toBeGreaterThanOrEqual(0)
      expect(segment.score).toBeLessThanOrEqual(100)
    }
  })
})

describe('compute — determinism', () => {
  it('returns an identical result for identical input', () => {
    expect(compute(perfect())).toEqual(compute(perfect()))
  })
})

describe('status — a high score does not override a critical blocker', () => {
  it('holds a 90+ project at needs_action when the restore plan is missing', () => {
    const input = perfect()
    input.deployment.hasBackupSignal = false

    const result = compute(input)

    expect(result.score).toBeGreaterThanOrEqual(READY_THRESHOLD)
    expect(result.status).toBe('needs_action')
    expect(result.blockers).toContainEqual(
      expect.objectContaining({ key: 'backup_undocumented', severity: 'critical' }),
    )
    expect(result.notReadyBecause).toContain('critical:backup_undocumented')
  })

  it('holds a high project at needs_action when an account owner is unknown', () => {
    const input = perfect()
    input.ownership.unrecordedServiceKeys = ['openai']

    const result = compute(input)

    expect(result.status).toBe('needs_action')
    expect(result.notReadyBecause).toContain('critical:owner_unknown')
  })

  it('holds at needs_action while interview questions are pending', () => {
    const input = perfect()
    input.questions = { pendingBySegment: { ownership: 1 }, pendingTotal: 1 }

    expect(compute(input).status).toBe('needs_action')
  })

  it('reaches ready only when score, blockers and questions all clear', () => {
    expect(compute(perfect()).status).toBe('ready')
  })
})

describe('segments — every lost point is explained', () => {
  it('attaches a reason code for each deduction', () => {
    const input = perfect()
    input.documentation = {
      readmeWords: 0,
      sectionsFound: [],
      docFileCount: 0,
      hasLicense: false,
    }

    const docs = compute(input).segments.find((s) => s.key === 'documentation')
    expect(docs?.score).toBeLessThan(100)
    expect(docs?.reasons.map((r) => r.code)).toEqual(
      expect.arrayContaining([
        'no_readme',
        'missing_section_install',
        'missing_section_run',
        'missing_section_env',
        'missing_section_deploy',
        'no_license',
      ]),
    )
    for (const reason of docs?.reasons ?? []) {
      expect(reason.delta).toBeLessThan(0)
      expect(reason.code).toMatch(/^[a-z0-9_]+$/)
    }
  })

  it('reports a full segment set every time', () => {
    const keys = compute(emptyInput()).segments.map((s) => s.key)
    expect(keys).toEqual([
      'documentation',
      'ownership',
      'backup_restore',
      'subscriptions',
      'run_deploy',
    ])
  })
})

describe('score responds to real change', () => {
  it('rises when accounts are transferred', () => {
    const before = perfect()
    before.ownership.entries = before.ownership.entries.map((entry) => ({
      ...entry,
      ownerSide: 'developer' as const,
      transferred: false,
    }))

    const after = perfect()

    expect(compute(after).score).toBeGreaterThan(compute(before).score)
  })

  it('rises when a pending question is answered', () => {
    const before = perfect()
    before.questions = { pendingBySegment: { ownership: 2 }, pendingTotal: 2 }

    const after = perfect()
    after.questions = { pendingBySegment: { ownership: 1 }, pendingTotal: 1 }

    expect(compute(after).score).toBeGreaterThan(compute(before).score)
  })
})
