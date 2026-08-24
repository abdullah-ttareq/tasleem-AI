import { z } from 'zod'

/**
 * Every model response is validated before it is trusted.
 *
 * The model produces prose and classifications only. It never supplies a
 * score, and any file or line it mentions is checked against the facts
 * we actually extracted. See ADR-0003 and guards.ts.
 */

export const localizedSchema = z.object({
  ar: z.string().min(1).max(2000),
  en: z.string().min(1).max(2000),
})

export const serviceExplanationSchema = z.object({
  serviceKey: z.string().min(1).max(64),
  summary: localizedSchema,
  clientImpact: localizedSchema,
})

export const riskSchema = z.object({
  key: z.string().min(1).max(64),
  severity: z.enum(['critical', 'warn']),
  text: localizedSchema,
  /** Optional evidence. Verified against the scan before storage. */
  evidencePath: z.string().max(512).nullable().optional(),
})

export const questionSchema = z.object({
  key: z.string().min(1).max(64),
  segmentKey: z.enum([
    'documentation',
    'ownership',
    'subscriptions',
    'run_deploy',
    'backup_restore',
  ]),
  question: localizedSchema,
  why: localizedSchema,
})

export const documentSectionSchema = z.object({
  sectionKey: z.string().min(1).max(64),
  audience: z.enum(['client', 'technician', 'both']),
  title: localizedSchema,
  body: localizedSchema,
})

/** The single analysis response. One request per scan, never one per file. */
export const analysisSchema = z.object({
  services: z.array(serviceExplanationSchema).max(40),
  risks: z.array(riskSchema).max(20),
  questions: z.array(questionSchema).max(12),
  sections: z.array(documentSectionSchema).max(12),
})

export type Analysis = z.infer<typeof analysisSchema>
export type ServiceExplanation = z.infer<typeof serviceExplanationSchema>
export type RiskItem = z.infer<typeof riskSchema>
export type QuestionItem = z.infer<typeof questionSchema>
export type DocumentSection = z.infer<typeof documentSectionSchema>

/** An assistant answer, with citations that must resolve to real chunks. */
export const answerSchema = z.object({
  /** True when the retrieved passages genuinely support an answer. */
  answered: z.boolean(),
  answer: z.string().min(1).max(4000),
  /** Indices into the passages given to the model, not free-form paths. */
  citedPassages: z.array(z.number().int().min(0).max(49)).max(6),
})

export type ModelAnswer = z.infer<typeof answerSchema>
