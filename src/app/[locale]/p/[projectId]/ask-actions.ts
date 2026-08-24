'use server'

import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getProjectRole, requireViewer } from '@/lib/auth/session'
import { answerFromPassages, type Citation, type Passage } from '@/features/rag'
import { AiError } from '@/features/ai/provider'
import { aiLimits, hasGroqConfig } from '@/lib/env'
import { assertLocalized } from '@/lib/i18n/localized'
import type { KnowledgeSearchRow } from '@/types/database'

export type AskResult = {
  answered: boolean
  answer: string
  citations: Citation[]
  escalated: boolean
  error?: string
  remaining?: number
}

const askSchema = z.object({
  projectId: z.string().uuid(),
  question: z.string().trim().min(3).max(1000),
  locale: z.enum(['ar', 'en']),
})

/**
 * Answer a question about a project.
 *
 * Retrieval is scoped by project_id in the query, and RLS scopes it
 * again by membership. The client portal's policy excludes source-code
 * chunks, so a client cannot retrieve code even through this path.
 */
export async function askProject(input: unknown): Promise<AskResult> {
  const parsed = askSchema.safeParse(input)
  if (!parsed.success) {
    return { answered: false, answer: '', citations: [], escalated: false, error: 'invalid_input' }
  }

  const viewer = await requireViewer()
  const { projectId, question } = parsed.data

  const role = await getProjectRole(projectId)
  if (!role) {
    return { answered: false, answer: '', citations: [], escalated: false, error: 'no_access' }
  }

  if (!hasGroqConfig()) {
    return {
      answered: false,
      answer: '',
      citations: [],
      escalated: false,
      error: 'not_configured',
    }
  }

  const supabase = await createClient()

  const { data: allowed } = await supabase.rpc('claim_ai_quota', {
    p_kind: 'question',
    p_limit: aiLimits.questionsPerDay,
  })
  if (allowed !== true) {
    return { answered: false, answer: '', citations: [], escalated: false, error: 'quota' }
  }

  const { data: rows } = await supabase.rpc('search_knowledge', {
    p_project_id: projectId,
    p_query: question,
    p_limit: 6,
  })

  const found = (rows ?? []) as KnowledgeSearchRow[]

  const passages: Passage[] = found.map((row) => ({
    id: row.id,
    kind: row.kind,
    path: row.path,
    lineStart: row.line_start,
    lineEnd: row.line_end,
    content: row.content,
  }))

  await supabase.from('chat_messages').insert({
    project_id: projectId,
    user_id: viewer.userId,
    portal: role,
    role: 'user',
    content: question,
  })

  let result: AskResult

  try {
    const answer = await answerFromPassages(question, passages)

    if (answer.answered && answer.citations.length > 0) {
      result = {
        answered: true,
        answer: answer.answer,
        citations: answer.citations,
        escalated: false,
      }
    } else {
      // No documented source: say so, and forward to the seller.
      const { data: question_row } = await supabase
        .from('open_questions')
        .insert({
          project_id: projectId,
          kind: 'escalation',
          question_i18n: assertLocalized({ ar: question, en: question }),
          asked_by: viewer.userId,
          status: 'pending',
        })
        .select('id')
        .maybeSingle<{ id: string }>()

      result = {
        answered: false,
        answer: '',
        citations: [],
        escalated: true,
      }

      await supabase.from('chat_messages').insert({
        project_id: projectId,
        user_id: viewer.userId,
        portal: role,
        role: 'assistant',
        content: '',
        citations: [],
        escalated: true,
        question_id: question_row?.id ?? null,
      })

      return result
    }
  } catch (error) {
    const code = error instanceof AiError ? error.code : 'upstream'
    return { answered: false, answer: '', citations: [], escalated: false, error: code }
  }

  await supabase.from('chat_messages').insert({
    project_id: projectId,
    user_id: viewer.userId,
    portal: role,
    role: 'assistant',
    content: result.answer,
    citations: result.citations.map((citation) => ({
      path: citation.path,
      lineStart: citation.lineStart,
      lineEnd: citation.lineEnd,
      snippet: citation.snippet,
      method: citation.method,
    })),
    escalated: false,
  })

  return result
}
