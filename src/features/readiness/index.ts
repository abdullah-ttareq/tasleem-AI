import {
  deriveBlockers,
  READY_THRESHOLD,
  RUBRIC_VERSION,
  SEGMENT_FUNCTIONS,
  SEGMENT_KEYS,
  WEIGHTS,
  type BlockerResult,
  type ReadinessInput,
  type ReadinessStatus,
  type SegmentResult,
} from './rubric'

export * from './rubric'

export type ReadinessResult = {
  score: number
  status: ReadinessStatus
  segments: SegmentResult[]
  blockers: BlockerResult[]
  rubricVersion: string
  /** Why the project is not `ready`. Empty when it is. */
  notReadyBecause: string[]
}

/**
 * Compute readiness.
 *
 * Pure and deterministic: the same input always yields the same score.
 * No I/O, no clock, no model. ADR-0003.
 */
export function compute(input: ReadinessInput): ReadinessResult {
  // Before a scan there are no facts, so there is nothing to score.
  // Running the segments anyway would read "no services recorded" as
  // "nothing wrong" and hand an untouched project a passing grade.
  if (!input.hasScan) {
    return {
      score: 0,
      status: 'draft',
      segments: SEGMENT_KEYS.map((key) => ({
        key,
        score: 0,
        weight: WEIGHTS[key],
        reasons: [{ code: 'no_scan', delta: -100 }],
      })),
      blockers: [],
      rubricVersion: RUBRIC_VERSION,
      notReadyBecause: ['no_scan'],
    }
  }

  const segments = SEGMENT_KEYS.map((key) => SEGMENT_FUNCTIONS[key](input))
  const blockers = deriveBlockers(input)

  const weighted = segments.reduce(
    (sum, segment) => sum + (segment.score * segment.weight) / 100,
    0,
  )
  const score = Math.max(0, Math.min(100, Math.round(weighted)))

  const criticals = blockers.filter((blocker) => blocker.severity === 'critical')
  const notReadyBecause: string[] = []

  if (score < READY_THRESHOLD) notReadyBecause.push('score_below_threshold')
  for (const blocker of criticals) notReadyBecause.push(`critical:${blocker.key}`)
  if (input.questions.pendingTotal > 0) notReadyBecause.push('questions_pending')

  // A high score never overrides a critical blocker. That is the whole
  // reason score and status are separate values.
  const status: ReadinessStatus =
    notReadyBecause.length === 0 ? 'ready' : 'needs_action'

  return { score, status, segments, blockers, rubricVersion: RUBRIC_VERSION, notReadyBecause }
}

/** An empty project: no scan yet, nothing known. */
export function emptyInput(): ReadinessInput {
  return {
    hasScan: false,
    documentation: { readmeWords: 0, sectionsFound: [], docFileCount: 0, hasLicense: false },
    services: { total: 0 },
    ownership: { entries: [], unrecordedServiceKeys: [] },
    subscriptions: { withCost: 0, total: 0 },
    deployment: {
      hasRunCommands: false,
      hasDeployTarget: false,
      hasCi: false,
      hasMigrations: false,
      hasBackupSignal: false,
    },
    questions: { pendingBySegment: {}, pendingTotal: 0 },
  }
}
