'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, FileText, MessageSquareQuote, Send } from 'lucide-react'
import { Button, Card, EmptyState, Input, Spinner } from '@/components/ui'
import type { Locale } from '@/i18n/routing'
import { askProject, type AskResult } from '@/app/[locale]/p/[projectId]/ask-actions'

type Turn = { question: string; result: AskResult }

/**
 * The project assistant.
 *
 * Every answer carries its sources. When nothing supports an answer the
 * assistant says so and the question is forwarded to the seller — it
 * never fills the gap with general knowledge.
 */
export function Assistant({
  projectId,
  locale,
}: {
  projectId: string
  locale: Locale
}) {
  const t = useTranslations('assistant')
  const tp = useTranslations('project')
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const question = draft.trim()
    if (question.length < 3 || pending) return

    setDraft('')
    startTransition(async () => {
      const result = await askProject({ projectId, question, locale })
      setTurns((previous) => [...previous, { question, result }])
    })
  }

  return (
    <Card className="flex flex-col p-6">
      <h2 className="flex items-center gap-2.5 text-[15px] font-semibold text-tas-ink">
        <MessageSquareQuote size={17} aria-hidden />
        {t('title')}
      </h2>
      <p className="mt-1.5 text-[13px] text-tas-muted">{t('sub')}</p>

      <div className="mt-5 flex flex-col gap-5">
        {turns.length === 0 && !pending && (
          <EmptyState title={t('empty')} body={t('emptyBody')} />
        )}

        {turns.map((turn, index) => (
          <div key={index} className="flex flex-col gap-3">
            <p className="self-start max-w-[88%] rounded-tas-md border border-tas-ink bg-tas-ink px-3.5 py-2.5 text-sm leading-[1.8] text-tas-bg">
              {turn.question}
            </p>

            {turn.result.error ? (
              <p
                role="alert"
                className="flex items-start gap-2.5 rounded-tas-lg border border-tas-bad bg-tas-bad/5 p-3.5 text-[13.5px] leading-[1.7] text-tas-bad"
              >
                <AlertTriangle size={15} aria-hidden className="mt-0.5 shrink-0" />
                <span>{tp(`aiErrors.${turn.result.error}` as 'aiErrors.upstream')}</span>
              </p>
            ) : turn.result.answered ? (
              <>
                <p className="rounded-tas-md border border-tas-border bg-tas-bg px-3.5 py-2.5 text-sm leading-[1.8] text-tas-ink">
                  {turn.result.answer}
                </p>
                <div className="rounded-tas-lg border border-tas-border bg-tas-bg p-3">
                  <p className="mb-2.5 flex items-center gap-2 text-[13px] font-medium text-tas-primary">
                    <FileText size={14} aria-hidden />
                    {t('sources')}
                  </p>
                  <ul className="flex flex-col gap-2.5">
                    {turn.result.citations.map((citation, position) => (
                      <li key={position}>
                        <p className="font-mono text-[11.5px] text-tas-muted" dir="ltr">
                          {citation.path}
                          {citation.lineStart ? `:${citation.lineStart}` : ''}
                          {citation.lineEnd && citation.lineEnd !== citation.lineStart
                            ? `-${citation.lineEnd}`
                            : ''}
                        </p>
                        <pre
                          dir="ltr"
                          className="tas-scroll mt-1 overflow-x-auto rounded-tas-lg bg-tas-ink px-3 py-2 font-mono text-[11.5px] leading-relaxed text-tas-on-dark"
                        >
                          {citation.snippet}
                        </pre>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : (
              <p className="rounded-tas-lg border border-tas-warn/40 bg-tas-warn/5 p-3.5 text-[13.5px] leading-[1.75] text-tas-warn">
                {t('noAnswer')}
              </p>
            )}
          </div>
        ))}

        {pending && <Spinner label={tp('analysisRunning')} />}
      </div>

      <form onSubmit={submit} className="mt-5 flex gap-2.5">
        <label htmlFor="ask-input" className="sr-only">
          {t('placeholder')}
        </label>
        <Input
          id="ask-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('placeholder')}
          maxLength={1000}
          disabled={pending}
          className="h-11 flex-1"
        />
        <Button
          type="submit"
          disabled={pending || draft.trim().length < 3}
          className="size-11 p-0"
          aria-label={t('send')}
        >
          <Send size={17} aria-hidden />
        </Button>
      </form>
    </Card>
  )
}
