'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requireViewer } from '@/lib/auth/session'
import { compute, RUBRIC_VERSION, type ReadinessInput, type SegmentKey } from '@/features/readiness'
import { analyzeScan } from '@/features/ai/analyze'
import { AiError } from '@/features/ai/provider'
import { generateInviteCode, hashCode, inviteUrl } from '@/features/invites/codes'
import { serverEnv, aiLimits, hasGroqConfig, publicEnv } from '@/lib/env'
import { assertLocalized } from '@/lib/i18n/localized'
import { defaultLocale, isLocale } from '@/i18n/routing'
import type {
  BlockerRow,
  DetectedServiceRow,
  OpenQuestionRow,
  OwnershipRow,
  ProjectRow,
  ScanRow,
} from '@/types/database'

export type ActionState = { error?: string; ok?: boolean; message?: string }

/** The shape the browser sends after a local scan. Validated, not trusted. */
const scanPayloadSchema = z.object({
  projectId: z.string().uuid(),
  archiveName: z.string().max(300),
  archiveBytes: z.number().int().min(0).max(200_000_000),
  contentHash: z.string().min(4).max(64),
  filesScanned: z.number().int().min(0).max(100_000),
  filesSkipped: z.number().int().min(0).max(200_000),
  languages: z.array(z.string().max(40)).max(30),
  stack: z.array(z.string().max(60)).max(40),
  services: z
    .array(
      z.object({
        serviceKey: z.string().max(64),
        name: z.string().max(120),
        category: z.string().max(30),
        evidencePath: z.string().max(512),
        evidenceLine: z.number().int().min(0).max(1_000_000),
        evidenceSnippet: z.string().max(400),
      }),
    )
    .max(60),
  envVars: z
    .array(
      z.object({
        // Mirrors the database CHECK: an identifier, never "KEY=value".
        name: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/).max(128),
        isSensitive: z.boolean(),
        isPublic: z.boolean(),
        foundInPath: z.string().max(512),
        foundInLine: z.number().int().min(0).max(1_000_000),
      }),
    )
    .max(400),
  routes: z
    .array(
      z.object({
        method: z.string().max(10),
        path: z.string().max(400),
        authMode: z.string().max(30).nullable(),
        filePath: z.string().max(512),
      }),
    )
    .max(300),
  deployment: z.object({
    hasDockerfile: z.boolean(),
    hasVercelConfig: z.boolean(),
    hasCi: z.boolean(),
    hasMigrations: z.boolean(),
    hasBackupSignal: z.boolean(),
    platforms: z.array(z.string().max(40)).max(20),
    runCommands: z.array(z.string().max(120)).max(20),
  }),
  documentation: z.object({
    readmeWords: z.number().int().min(0).max(1_000_000),
    sectionsFound: z.array(z.string().max(40)).max(30),
    docFileCount: z.number().int().min(0).max(10_000),
    hasLicense: z.boolean(),
  }),
  chunks: z
    .array(
      z.object({
        path: z.string().max(512),
        lineStart: z.number().int().min(0),
        lineEnd: z.number().int().min(0),
        content: z.string().max(8000),
      }),
    )
    .max(400),
})

export type ScanPayload = z.infer<typeof scanPayloadSchema>

async function assertOwnsProject(projectId: string): Promise<ProjectRow | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .maybeSingle<ProjectRow>()
  return data ?? null
}

/**
 * Recompute readiness from what is stored, and persist the result.
 *
 * Always derived from the database, never from anything the browser
 * sent, so the score cannot be spoofed by a crafted request.
 */
export async function recomputeReadiness(projectId: string): Promise<void> {
  const supabase = await createClient()

  const [{ data: scan }, { data: services }, { data: ledger }, { data: questions }] =
    await Promise.all([
      supabase
        .from('scans')
        .select('*')
        .eq('project_id', projectId)
        .eq('status', 'done')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle<ScanRow>(),
      supabase
        .from('detected_services')
        .select('*')
        .eq('project_id', projectId)
        .returns<DetectedServiceRow[]>(),
      supabase
        .from('ownership_ledger')
        .select('*')
        .eq('project_id', projectId)
        .returns<OwnershipRow[]>(),
      supabase
        .from('open_questions')
        .select('*')
        .eq('project_id', projectId)
        .eq('kind', 'interview')
        .eq('status', 'pending')
        .returns<OpenQuestionRow[]>(),
    ])

  const ledgerRows = ledger ?? []
  const serviceRows = services ?? []
  const questionRows = questions ?? []

  const ledgerKeys = new Set(ledgerRows.map((row) => row.service_key))
  const unrecorded = serviceRows
    .map((row) => row.service_key)
    .filter((key) => !ledgerKeys.has(key))

  const pendingBySegment: Partial<Record<SegmentKey, number>> = {}
  for (const question of questionRows) {
    const key = question.segment_key as SegmentKey | null
    if (key) pendingBySegment[key] = (pendingBySegment[key] ?? 0) + 1
  }

  // Deployment and documentation facts come from the stored scan, never
  // from the request that triggered this recompute.
  const storedFacts = (scan?.facts ?? {}) as {
    deployment?: {
      hasVercelConfig?: boolean
      hasDockerfile?: boolean
      hasCi?: boolean
      hasMigrations?: boolean
      hasBackupSignal?: boolean
      runCommands?: string[]
      platforms?: string[]
    }
    documentation?: {
      readmeWords?: number
      sectionsFound?: string[]
      docFileCount?: number
      hasLicense?: boolean
    }
  }

  const deployment = storedFacts.deployment ?? {}
  const documentation = storedFacts.documentation ?? {}

  const input: ReadinessInput = {
    hasScan: Boolean(scan),
    documentation: {
      readmeWords: documentation.readmeWords ?? 0,
      sectionsFound: documentation.sectionsFound ?? [],
      docFileCount: documentation.docFileCount ?? 0,
      hasLicense: documentation.hasLicense ?? false,
    },
    services: { total: serviceRows.length },
    ownership: {
      entries: ledgerRows.map((row) => ({
        serviceKey: row.service_key,
        ownerSide: row.owner_side,
        transferred: row.transferred_at !== null,
      })),
      unrecordedServiceKeys: unrecorded,
    },
    subscriptions: {
      withCost: ledgerRows.filter((row) => row.cost_monthly !== null).length,
      total: ledgerRows.length,
    },
    deployment: {
      hasRunCommands: (deployment.runCommands?.length ?? 0) > 0,
      hasDeployTarget:
        Boolean(deployment.hasVercelConfig) ||
        Boolean(deployment.hasDockerfile) ||
        (deployment.platforms?.length ?? 0) > 0,
      hasCi: Boolean(deployment.hasCi),
      hasMigrations: Boolean(deployment.hasMigrations),
      hasBackupSignal: Boolean(deployment.hasBackupSignal),
    },
    questions: {
      pendingBySegment,
      pendingTotal: questionRows.length,
    },
  }

  const result = compute(input)

  await supabase
    .from('projects')
    .update({
      readiness_score: result.score,
      readiness_status: result.status,
      rubric_version: result.rubricVersion,
      score_computed_at: new Date().toISOString(),
    })
    .eq('id', projectId)

  await supabase.from('readiness_segments').delete().eq('project_id', projectId)
  await supabase.from('readiness_segments').insert(
    result.segments.map((segment) => ({
      project_id: projectId,
      segment_key: segment.key,
      score: segment.score,
      weight: segment.weight,
      reasons: segment.reasons,
      rubric_version: RUBRIC_VERSION,
    })),
  )

  await supabase.from('blockers').delete().eq('project_id', projectId)
  if (result.blockers.length > 0) {
    await supabase.from('blockers').insert(
      result.blockers.map((blocker) => ({
        project_id: projectId,
        blocker_key: blocker.key,
        text_i18n: { ar: blocker.key, en: blocker.key },
        owner_side: blocker.ownerSide,
        severity: blocker.severity,
        segment_key: blocker.segmentKey,
      })),
    )
  }
}

export async function saveScanResults(payload: unknown): Promise<ActionState> {
  const parsed = scanPayloadSchema.safeParse(payload)
  if (!parsed.success) return { error: 'invalid_input' }

  const viewer = await requireViewer()
  const data = parsed.data

  const project = await assertOwnsProject(data.projectId)
  if (!project) return { error: 'not_found' }

  const supabase = await createClient()

  const { data: scan, error: scanError } = await supabase
    .from('scans')
    .insert({
      project_id: data.projectId,
      status: 'done',
      content_hash: data.contentHash,
      archive_name: data.archiveName,
      archive_bytes: data.archiveBytes,
      files_scanned: data.filesScanned,
      files_skipped: data.filesSkipped,
      languages: data.languages,
      facts: { deployment: data.deployment, documentation: data.documentation },
      finished_at: new Date().toISOString(),
      triggered_by: viewer.userId,
    })
    .select('id')
    .single<{ id: string }>()

  if (scanError || !scan) return { error: 'save_failed' }

  if (data.services.length > 0) {
    await supabase.from('detected_services').insert(
      data.services.map((service) => ({
        project_id: data.projectId,
        scan_id: scan.id,
        service_key: service.serviceKey,
        name: service.name,
        category: service.category,
        evidence_path: service.evidencePath,
        evidence_line: service.evidenceLine,
        evidence_snippet: service.evidenceSnippet,
        source: 'parsed' as const,
      })),
    )
  }

  if (data.envVars.length > 0) {
    await supabase.from('env_vars').insert(
      data.envVars.map((variable) => ({
        project_id: data.projectId,
        scan_id: scan.id,
        name: variable.name,
        is_sensitive: variable.isSensitive,
        is_public: variable.isPublic,
        found_in_path: variable.foundInPath,
        found_in_line: variable.foundInLine,
      })),
    )
  }

  if (data.routes.length > 0) {
    await supabase.from('api_routes').insert(
      data.routes.map((route) => ({
        project_id: data.projectId,
        scan_id: scan.id,
        method: route.method,
        path: route.path,
        auth_mode: route.authMode,
        file_path: route.filePath,
        source: 'parsed' as const,
      })),
    )
  }

  // Seed the ownership ledger from what the scan found, so the seller
  // has a row to confirm rather than a blank page.
  for (const service of data.services) {
    await supabase.from('ownership_ledger').upsert(
      {
        project_id: data.projectId,
        service_key: service.serviceKey,
        name: service.name,
        category: service.category,
        owner_side: 'developer' as const,
      },
      { onConflict: 'project_id,service_key', ignoreDuplicates: true },
    )
  }

  // Replace the knowledge index with this scan's chunks.
  await supabase.from('knowledge_chunks').delete().eq('project_id', data.projectId).eq('kind', 'file')
  if (data.chunks.length > 0) {
    await supabase.from('knowledge_chunks').insert(
      data.chunks.map((chunk) => ({
        project_id: data.projectId,
        scan_id: scan.id,
        kind: 'file' as const,
        path: chunk.path,
        line_start: chunk.lineStart,
        line_end: chunk.lineEnd,
        content: chunk.content,
      })),
    )
  }

  await supabase
    .from('projects')
    .update({
      stack: data.stack,
      last_scanned_at: new Date().toISOString(),
    })
    .eq('id', data.projectId)

  await recomputeReadiness(data.projectId)
  revalidatePath(`/[locale]/workspace/projects/${data.projectId}`, 'page')

  return { ok: true, message: scan.id }
}

/** Run the AI analysis for the newest scan. One request, quota-checked. */
export async function runAnalysis(projectId: string, localeRaw: string): Promise<ActionState> {
  const locale = isLocale(localeRaw) ? localeRaw : defaultLocale
  await requireViewer()

  if (!hasGroqConfig()) return { error: 'not_configured' }

  const supabase = await createClient()

  const { data: scan } = await supabase
    .from('scans')
    .select('*')
    .eq('project_id', projectId)
    .eq('status', 'done')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle<ScanRow>()

  if (!scan) return { error: 'no_scan' }
  if (scan.ai_status === 'ok') return { ok: true }

  const { data: allowed } = await supabase.rpc('claim_ai_quota', {
    p_kind: 'analysis',
    p_limit: aiLimits.analysesPerDay,
  })
  if (allowed !== true) return { error: 'quota' }

  const { data: services } = await supabase
    .from('detected_services')
    .select('*')
    .eq('scan_id', scan.id)
    .returns<DetectedServiceRow[]>()

  const { data: envVars } = await supabase
    .from('env_vars')
    .select('*')
    .eq('scan_id', scan.id)
    .returns<{ name: string; is_sensitive: boolean; found_in_path: string | null }[]>()

  const { data: routes } = await supabase
    .from('api_routes')
    .select('*')
    .eq('scan_id', scan.id)
    .returns<{ method: string; path: string; auth_mode: string | null; file_path: string | null }[]>()

  const { data: chunks } = await supabase
    .from('knowledge_chunks')
    .select('path, content, line_start, line_end')
    .eq('project_id', projectId)
    .eq('kind', 'file')
    .limit(200)
    .returns<{ path: string | null; content: string; line_start: number; line_end: number }[]>()

  // The deployment and documentation facts were stored with the scan.
  // Passing empty objects here would hide half the project from the model.
  const stored = (scan.facts ?? {}) as {
    deployment?: Partial<{
      hasDockerfile: boolean
      hasCompose: boolean
      hasVercelConfig: boolean
      hasCi: boolean
      hasBackupSignal: boolean
      hasMigrations: boolean
      platforms: string[]
      runCommands: string[]
    }>
    documentation?: Partial<{
      readmeWords: number
      sectionsFound: string[]
      docFileCount: number
      hasLicense: boolean
    }>
  }

  try {
    const report = await analyzeScan({
      manifest: {
        packageManagers: [],
        frameworks: [],
        languages: scan.languages,
        runtimeVersions: {},
        scripts: {},
        dependencyCount: 0,
        dependencies: [],
      },
      services: (services ?? []).map((service) => ({
        serviceKey: service.service_key,
        name: service.name,
        category: service.category as 'other',
        evidencePath: service.evidence_path ?? '',
        evidenceLine: service.evidence_line ?? 1,
        evidenceSnippet: service.evidence_snippet ?? '',
        source: 'parsed',
      })),
      envVars: (envVars ?? []).map((variable) => ({
        name: variable.name,
        isSensitive: variable.is_sensitive,
        isPublic: false,
        foundInPath: variable.found_in_path ?? '',
        foundInLine: 1,
      })),
      routes: (routes ?? []).map((route) => ({
        method: route.method,
        path: route.path,
        authMode: route.auth_mode,
        filePath: route.file_path ?? '',
      })),
      deployment: {
        hasDockerfile: stored.deployment?.hasDockerfile ?? false,
        hasCompose: stored.deployment?.hasCompose ?? false,
        hasVercelConfig: stored.deployment?.hasVercelConfig ?? false,
        hasCi: stored.deployment?.hasCi ?? false,
        hasBackupSignal: stored.deployment?.hasBackupSignal ?? false,
        hasMigrations: stored.deployment?.hasMigrations ?? false,
        platforms: stored.deployment?.platforms ?? [],
        runCommands: stored.deployment?.runCommands ?? [],
        notes: [],
      },
      documentation: {
        readmePath: null,
        readmeExcerpt: null,
        readmeWords: stored.documentation?.readmeWords ?? 0,
        docFiles: [],
        hasLicense: stored.documentation?.hasLicense ?? false,
        hasContributing: false,
        sectionsFound: stored.documentation?.sectionsFound ?? [],
      },
      counters: {
        entriesSeen: 0,
        filesRead: scan.files_scanned,
        filesSkipped: scan.files_skipped,
        bytesInflated: 0,
        skippedByReason: {},
      },
      contentHash: scan.content_hash ?? '',
      chunks: (chunks ?? []).map((chunk) => ({
        path: chunk.path ?? '',
        lineStart: chunk.line_start,
        lineEnd: chunk.line_end,
        content: chunk.content,
      })),
    })

    const { analysis } = report

    for (const explained of analysis.services) {
      await supabase
        .from('detected_services')
        .update({ summary_i18n: assertLocalized(explained.summary) })
        .eq('scan_id', scan.id)
        .eq('service_key', explained.serviceKey)
    }

    for (const question of analysis.questions) {
      await supabase.from('open_questions').upsert(
        {
          project_id: projectId,
          kind: 'interview' as const,
          question_key: question.key,
          question_i18n: assertLocalized(question.question),
          why_i18n: assertLocalized(question.why),
          segment_key: question.segmentKey,
        },
        { onConflict: 'project_id,question_key', ignoreDuplicates: true },
      )
    }

    // Env var names are technical detail. The model writes them into
    // free prose, where no RLS policy can catch them, so any section that
    // mentions one is forced to the technician audience regardless of
    // what the model asked for.
    const mentionsEnvName = (text: string) =>
      /[A-Z][A-Z0-9]*(?:_[A-Z0-9]+){1,}/.test(text)

    for (const [index, section] of analysis.sections.entries()) {
      const technical =
        mentionsEnvName(section.body.ar) || mentionsEnvName(section.body.en)
      const audience = technical ? ('technician' as const) : section.audience

      await supabase.from('documents').upsert(
        {
          project_id: projectId,
          scan_id: scan.id,
          section_key: section.sectionKey,
          audience,
          title_i18n: assertLocalized(section.title),
          body_i18n: assertLocalized(section.body),
          status: 'needs_review' as const,
          sort_order: index,
        },
        { onConflict: 'project_id,section_key' },
      )
    }

    // Index the generated documents so the assistant can cite them.
    await supabase
      .from('knowledge_chunks')
      .delete()
      .eq('project_id', projectId)
      .eq('kind', 'document')

    const { data: documents } = await supabase
      .from('documents')
      .select('id, section_key, body_i18n')
      .eq('project_id', projectId)
      .returns<{ id: string; section_key: string; body_i18n: { ar: string; en: string } }[]>()

    if (documents && documents.length > 0) {
      await supabase.from('knowledge_chunks').insert(
        documents.flatMap((document) =>
          (['ar', 'en'] as const).map((language) => ({
            project_id: projectId,
            kind: 'document' as const,
            document_id: document.id,
            path: `handover/${document.section_key}.${language}.md`,
            line_start: 1,
            line_end: 1,
            content: document.body_i18n[language].slice(0, 8000),
          })),
        ),
      )
    }

    await supabase
      .from('scans')
      .update({ ai_status: 'ok', ai_error: null })
      .eq('id', scan.id)

    await recomputeReadiness(projectId)
    revalidatePath(`/${locale}/workspace/projects/${projectId}`)

    return { ok: true }
  } catch (error) {
    const code = error instanceof AiError ? error.code : 'upstream'
    await supabase
      .from('scans')
      .update({
        ai_status: code === 'rate_limited' ? 'rate_limited' : 'failed',
        ai_error: code,
      })
      .eq('id', scan.id)

    revalidatePath(`/${locale}/workspace/projects/${projectId}`)
    return { error: code }
  }
}

const answerSchema = z.object({
  questionId: z.string().uuid(),
  projectId: z.string().uuid(),
  answer: z.string().trim().min(2).max(4000),
  locale: z.string(),
})

export async function answerQuestion(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = answerSchema.safeParse({
    questionId: formData.get('questionId'),
    projectId: formData.get('projectId'),
    answer: formData.get('answer'),
    locale: formData.get('locale'),
  })
  if (!parsed.success) return { error: 'invalid_input' }

  const viewer = await requireViewer()
  const supabase = await createClient()

  const { error } = await supabase
    .from('open_questions')
    .update({
      status: 'answered',
      answer: parsed.data.answer,
      answered_by: viewer.userId,
      answered_at: new Date().toISOString(),
      indexed_at: new Date().toISOString(),
    })
    .eq('id', parsed.data.questionId)

  if (error) return { error: 'save_failed' }

  // The seller's answer joins the knowledge base, so the assistant can
  // cite it from now on.
  const { data: question } = await supabase
    .from('open_questions')
    .select('question_i18n, answer')
    .eq('id', parsed.data.questionId)
    .maybeSingle<{ question_i18n: { ar: string; en: string }; answer: string | null }>()

  if (question?.answer) {
    await supabase.from('knowledge_chunks').insert({
      project_id: parsed.data.projectId,
      kind: 'answer' as const,
      question_id: parsed.data.questionId,
      path: 'handover/seller-answers.md',
      line_start: 1,
      line_end: 1,
      content: `Q: ${question.question_i18n.en}\nQ(ar): ${question.question_i18n.ar}\nA: ${question.answer}`,
    })
  }

  await recomputeReadiness(parsed.data.projectId)
  const locale = isLocale(parsed.data.locale) ? parsed.data.locale : defaultLocale
  revalidatePath(`/${locale}/workspace/projects/${parsed.data.projectId}`)

  return { ok: true }
}

export async function confirmTransfer(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ledgerId = z.string().uuid().safeParse(formData.get('ledgerId'))
  const projectId = z.string().uuid().safeParse(formData.get('projectId'))
  if (!ledgerId.success || !projectId.success) return { error: 'invalid_input' }

  const viewer = await requireViewer()
  const supabase = await createClient()

  const { error } = await supabase
    .from('ownership_ledger')
    .update({
      owner_side: 'client',
      transferred_at: new Date().toISOString(),
      transferred_by: viewer.userId,
    })
    .eq('id', ledgerId.data)

  if (error) return { error: 'save_failed' }

  await recomputeReadiness(projectId.data)
  const localeValue = formData.get('locale')
  const locale = isLocale(localeValue) ? localeValue : defaultLocale
  revalidatePath(`/${locale}/workspace/projects/${projectId.data}`)

  return { ok: true }
}

/**
 * Issue an invite.
 *
 * The full code is returned once, in this response, and never stored.
 * What lands in the database is its hash.
 */
export async function createInvite(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const schema = z.object({
    projectId: z.string().uuid(),
    role: z.enum(['client', 'technician']),
    locale: z.string(),
  })

  const parsed = schema.safeParse({
    projectId: formData.get('projectId'),
    role: formData.get('role'),
    locale: formData.get('locale'),
  })
  if (!parsed.success) return { error: 'invalid_input' }

  const viewer = await requireViewer()
  const locale = isLocale(parsed.data.locale) ? parsed.data.locale : defaultLocale

  const { code, prefix } = generateInviteCode()
  const supabase = await createClient()

  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

  const { error } = await supabase.from('invites').insert({
    project_id: parsed.data.projectId,
    code_hash: hashCode(code, serverEnv.inviteCodePepper),
    code_prefix: prefix,
    role: parsed.data.role,
    status: 'not_sent',
    expires_at: expiresAt,
    created_by: viewer.userId,
  })

  if (error) return { error: 'save_failed' }

  revalidatePath(`/${locale}/workspace/projects/${parsed.data.projectId}`)
  return { ok: true, message: inviteUrl(code, locale, publicEnv.appUrl) }
}

export async function revokeInvite(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const inviteId = z.string().uuid().safeParse(formData.get('inviteId'))
  const projectId = z.string().uuid().safeParse(formData.get('projectId'))
  if (!inviteId.success || !projectId.success) return { error: 'invalid_input' }

  await requireViewer()
  const supabase = await createClient()

  const { error } = await supabase
    .from('invites')
    .update({ status: 'revoked', revoked_at: new Date().toISOString() })
    .eq('id', inviteId.data)

  if (error) return { error: 'save_failed' }

  const localeValue = formData.get('locale')
  const locale = isLocale(localeValue) ? localeValue : defaultLocale
  revalidatePath(`/${locale}/workspace/projects/${projectId.data}`)
  return { ok: true }
}

export type { BlockerRow }
