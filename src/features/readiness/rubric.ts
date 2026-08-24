/**
 * The readiness rubric.
 *
 * Weights and rules live here, versioned. No model participates in
 * scoring — see ADR-0003.
 */

export const RUBRIC_VERSION = 'rubric-1.0'

export const SEGMENT_KEYS = [
  'documentation',
  'ownership',
  'backup_restore',
  'subscriptions',
  'run_deploy',
] as const

export type SegmentKey = (typeof SEGMENT_KEYS)[number]

/** Sums to 100. Changing these requires a new RUBRIC_VERSION. */
export const WEIGHTS: Record<SegmentKey, number> = {
  documentation: 25,
  ownership: 25,
  backup_restore: 20,
  subscriptions: 15,
  run_deploy: 15,
}

/** The score at which handover may be approved, all else being clear. */
export const READY_THRESHOLD = 80

export type Reason = {
  /** Translation key. The sentence lives in messages/*.json. */
  code: string
  /** Points lost, negative. */
  delta: number
}

export type SegmentResult = {
  key: SegmentKey
  score: number
  weight: number
  reasons: Reason[]
}

export type BlockerResult = {
  key: string
  severity: 'critical' | 'warn'
  ownerSide: 'developer' | 'client'
  segmentKey: SegmentKey
}

export type ReadinessStatus = 'draft' | 'scanning' | 'needs_action' | 'ready' | 'approved'

/** Everything the rubric needs, and nothing else. Assembled by the caller. */
export type ReadinessInput = {
  hasScan: boolean
  documentation: {
    readmeWords: number
    sectionsFound: string[]
    docFileCount: number
    hasLicense: boolean
  }
  services: { total: number }
  ownership: {
    /** One row per external account the project depends on. */
    entries: { serviceKey: string; ownerSide: 'developer' | 'client'; transferred: boolean }[]
    /** Services detected in code with no ownership row at all. */
    unrecordedServiceKeys: string[]
  }
  subscriptions: {
    /** Ownership rows carrying a cost figure. */
    withCost: number
    total: number
  }
  deployment: {
    hasRunCommands: boolean
    hasDeployTarget: boolean
    hasCi: boolean
    hasMigrations: boolean
    hasBackupSignal: boolean
  }
  questions: {
    /** Unanswered seller-interview questions, by segment. */
    pendingBySegment: Partial<Record<SegmentKey, number>>
    pendingTotal: number
  }
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

/** Apply reasons to a full score and report both. */
function score(reasons: Reason[]): { score: number; reasons: Reason[] } {
  const total = reasons.reduce((sum, reason) => sum + reason.delta, 100)
  return { score: clamp(total), reasons }
}

const REQUIRED_DOC_SECTIONS = ['install', 'run', 'env', 'deploy'] as const

function documentationSegment(input: ReadinessInput): SegmentResult {
  const reasons: Reason[] = []
  const { readmeWords, sectionsFound, docFileCount, hasLicense } = input.documentation

  if (readmeWords === 0) {
    reasons.push({ code: 'no_readme', delta: -45 })
  } else if (readmeWords < 120) {
    reasons.push({ code: 'readme_too_short', delta: -20 })
  }

  for (const section of REQUIRED_DOC_SECTIONS) {
    if (!sectionsFound.includes(section)) {
      reasons.push({ code: `missing_section_${section}`, delta: -10 })
    }
  }

  if (docFileCount === 0 && readmeWords < 400) {
    reasons.push({ code: 'no_supporting_docs', delta: -8 })
  }
  if (!hasLicense) reasons.push({ code: 'no_license', delta: -5 })

  const pending = input.questions.pendingBySegment.documentation ?? 0
  if (pending > 0) reasons.push({ code: 'unanswered_questions', delta: -5 * pending })

  return { key: 'documentation', weight: WEIGHTS.documentation, ...score(reasons) }
}

function ownershipSegment(input: ReadinessInput): SegmentResult {
  const reasons: Reason[] = []
  const { entries, unrecordedServiceKeys } = input.ownership

  if (entries.length === 0 && input.services.total > 0) {
    reasons.push({ code: 'no_ownership_ledger', delta: -70 })
  } else {
    const untransferred = entries.filter((entry) => !entry.transferred).length
    if (untransferred > 0 && entries.length > 0) {
      const share = untransferred / entries.length
      reasons.push({ code: 'accounts_not_transferred', delta: -Math.round(share * 60) })
    }
  }

  if (unrecordedServiceKeys.length > 0) {
    reasons.push({
      code: 'services_without_owner',
      delta: -Math.min(40, unrecordedServiceKeys.length * 10),
    })
  }

  const pending = input.questions.pendingBySegment.ownership ?? 0
  if (pending > 0) reasons.push({ code: 'unanswered_questions', delta: -8 * pending })

  return { key: 'ownership', weight: WEIGHTS.ownership, ...score(reasons) }
}

function backupSegment(input: ReadinessInput): SegmentResult {
  const reasons: Reason[] = []
  const pending = input.questions.pendingBySegment.backup_restore ?? 0

  if (!input.deployment.hasBackupSignal) {
    reasons.push({ code: 'no_backup_schedule', delta: -45 })
    reasons.push({ code: 'no_restore_test', delta: -20 })
  }
  if (!input.deployment.hasMigrations) {
    reasons.push({ code: 'no_migrations', delta: -10 })
  }
  if (pending > 0) reasons.push({ code: 'unanswered_questions', delta: -15 * pending })

  return { key: 'backup_restore', weight: WEIGHTS.backup_restore, ...score(reasons) }
}

function subscriptionsSegment(input: ReadinessInput): SegmentResult {
  const reasons: Reason[] = []
  const { withCost, total } = input.subscriptions

  if (total === 0 && input.services.total > 0) {
    reasons.push({ code: 'no_cost_recorded', delta: -60 })
  } else if (total > 0) {
    const missing = total - withCost
    if (missing > 0) {
      reasons.push({
        code: 'costs_incomplete',
        delta: -Math.round((missing / total) * 50),
      })
    }
  }

  const pending = input.questions.pendingBySegment.subscriptions ?? 0
  if (pending > 0) reasons.push({ code: 'unanswered_questions', delta: -10 * pending })

  return { key: 'subscriptions', weight: WEIGHTS.subscriptions, ...score(reasons) }
}

function runDeploySegment(input: ReadinessInput): SegmentResult {
  const reasons: Reason[] = []
  const { hasRunCommands, hasDeployTarget, hasCi } = input.deployment

  if (!hasRunCommands) reasons.push({ code: 'no_run_commands', delta: -35 })
  if (!hasDeployTarget) reasons.push({ code: 'no_deploy_target', delta: -30 })
  if (!hasCi) reasons.push({ code: 'no_ci', delta: -10 })

  const pending = input.questions.pendingBySegment.run_deploy ?? 0
  if (pending > 0) reasons.push({ code: 'unanswered_questions', delta: -10 * pending })

  return { key: 'run_deploy', weight: WEIGHTS.run_deploy, ...score(reasons) }
}

export const SEGMENT_FUNCTIONS: Record<SegmentKey, (input: ReadinessInput) => SegmentResult> =
  {
    documentation: documentationSegment,
    ownership: ownershipSegment,
    backup_restore: backupSegment,
    subscriptions: subscriptionsSegment,
    run_deploy: runDeploySegment,
  }

/**
 * Blockers, derived from the same facts.
 *
 * A critical blocker stops `ready` no matter how high the score is. The
 * two named in the product brief — an unknown owner for an essential
 * account, and no documented restore plan — are exactly these.
 */
export function deriveBlockers(input: ReadinessInput): BlockerResult[] {
  const blockers: BlockerResult[] = []

  if (!input.deployment.hasBackupSignal) {
    blockers.push({
      key: 'backup_undocumented',
      severity: 'critical',
      ownerSide: 'developer',
      segmentKey: 'backup_restore',
    })
  }

  if (input.ownership.unrecordedServiceKeys.length > 0) {
    blockers.push({
      key: 'owner_unknown',
      severity: 'critical',
      ownerSide: 'developer',
      segmentKey: 'ownership',
    })
  }

  const untransferred = input.ownership.entries.filter((entry) => !entry.transferred)
  if (untransferred.length > 0) {
    blockers.push({
      key: 'accounts_pending_transfer',
      severity: 'warn',
      ownerSide: 'developer',
      segmentKey: 'ownership',
    })
  }

  if (!input.deployment.hasRunCommands) {
    blockers.push({
      key: 'run_undocumented',
      severity: 'warn',
      ownerSide: 'developer',
      segmentKey: 'run_deploy',
    })
  }

  if (input.questions.pendingTotal > 0) {
    blockers.push({
      key: 'questions_pending',
      severity: 'warn',
      ownerSide: 'developer',
      segmentKey: 'documentation',
    })
  }

  return blockers
}
