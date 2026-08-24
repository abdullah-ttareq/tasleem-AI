'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { CheckCircle2, CircleHelp } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Input } from '@/components/ui'
import type { Locale } from '@/i18n/routing'
import { answerQuestion, type ActionState } from './actions'
import type { OpenQuestionRow } from '@/types/database'

/**
 * The seller answers what the code cannot reveal.
 *
 * Each answer is stored and indexed, so the assistant can cite it from
 * then on, and the readiness score is recomputed.
 */
export function QuestionsPanel({
  projectId,
  locale,
  questions,
}: {
  projectId: string
  locale: Locale
  questions: OpenQuestionRow[]
}) {
  const t = useTranslations('project')
  const pending = questions.filter((question) => question.status === 'pending')
  const answered = questions.filter((question) => question.status === 'answered')

  return (
    <Card className="p-6">
      <h2 className="mb-4 flex items-center gap-2.5 text-[15px] font-semibold text-tas-ink">
        <CircleHelp size={17} aria-hidden />
        {t('tabs.questions')}
        <span className="ms-auto font-mono text-xs text-tas-muted" dir="ltr">
          {answered.length}/{questions.length}
        </span>
      </h2>

      {questions.length === 0 ? (
        <EmptyState title={t('noScanYet')} body={t('analysisNote')} />
      ) : (
        <ul className="flex flex-col gap-4">
          {pending.map((question) => (
            <QuestionRow
              key={question.id}
              question={question}
              projectId={projectId}
              locale={locale}
            />
          ))}
          {answered.map((question) => (
            <li
              key={question.id}
              className="rounded-tas-lg border border-tas-border-soft bg-tas-bg p-4"
            >
              <p className="text-sm leading-[1.8] text-tas-ink">
                {question.question_i18n[locale]}
              </p>
              <p className="mt-2.5 flex items-start gap-2 text-[13.5px] leading-[1.7] text-tas-ok">
                <CheckCircle2 size={15} aria-hidden className="mt-0.5 shrink-0" />
                <span>{question.answer}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function QuestionRow({
  question,
  projectId,
  locale,
}: {
  question: OpenQuestionRow
  projectId: string
  locale: Locale
}) {
  const t = useTranslations('project')
  const [state, formAction, busy] = useActionState<ActionState, FormData>(
    answerQuestion,
    {},
  )

  return (
    <li className="rounded-tas-lg border border-tas-border-soft bg-tas-bg p-4">
      <div className="flex flex-wrap items-start gap-2.5">
        <p className="min-w-0 flex-1 text-sm leading-[1.8] text-tas-ink">
          {question.question_i18n[locale]}
        </p>
        <Badge tone="warn">{t('pending')}</Badge>
      </div>

      {question.why_i18n && (
        <p className="mt-1.5 text-[12.5px] text-tas-muted">
          {t('whyMissing')}: {question.why_i18n[locale]}
        </p>
      )}

      <form action={formAction} className="mt-3 flex flex-wrap gap-2">
        <input type="hidden" name="questionId" value={question.id} />
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="locale" value={locale} />
        <label htmlFor={`answer-${question.id}`} className="sr-only">
          {t('answer')}
        </label>
        <Input
          id={`answer-${question.id}`}
          name="answer"
          required
          maxLength={4000}
          className="h-10 min-w-[200px] flex-1"
          placeholder={t('answer')}
        />
        <Button type="submit" variant="secondary" size="sm" disabled={busy}>
          {t('saveAnswer')}
        </Button>
      </form>

      {state.error && (
        <p role="alert" className="mt-2 text-[13px] text-tas-bad">
          {t('aiErrors.upstream')}
        </p>
      )}
    </li>
  )
}
