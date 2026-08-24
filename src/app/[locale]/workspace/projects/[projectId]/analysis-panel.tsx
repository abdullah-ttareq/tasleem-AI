'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react'
import { Button, Card, Spinner } from '@/components/ui'
import type { Locale } from '@/i18n/routing'
import { runAnalysis } from './actions'

/**
 * Runs the single AI analysis for the newest scan.
 *
 * Results are stored, so a page refresh does not re-analyse and does not
 * spend quota. On failure the panel shows the real reason and offers a
 * retry — it never fabricates a result.
 */
export function AnalysisPanel({
  projectId,
  locale,
  aiStatus,
  aiError,
  configured,
}: {
  projectId: string
  locale: Locale
  aiStatus: 'none' | 'ok' | 'failed' | 'rate_limited'
  aiError: string | null
  configured: boolean
}) {
  const t = useTranslations('project')
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(
    aiStatus === 'failed' || aiStatus === 'rate_limited' ? aiError : null,
  )

  // No provider configured: hide the affordance rather than show a
  // button that cannot work.
  if (!configured) return null

  function run() {
    setError(null)
    startTransition(async () => {
      const result = await runAnalysis(projectId, locale)
      if (result.error) setError(result.error)
      else router.refresh()
    })
  }

  return (
    <Card className="p-6">
      <h2 className="flex items-center gap-2.5 text-[15px] font-semibold text-tas-ink">
        <Sparkles size={17} aria-hidden />
        {t('runAnalysis')}
      </h2>
      <p className="mt-2 text-sm leading-[1.8] text-tas-text-2">{t('analysisNote')}</p>

      {aiStatus === 'ok' ? (
        <p className="mt-5 flex items-center gap-2.5 text-[13.5px] text-tas-ok">
          <CheckCircle2 size={16} aria-hidden />
          {t('analysisDone')}
        </p>
      ) : pending ? (
        <div className="mt-5">
          <Spinner label={t('analysisRunning')} />
        </div>
      ) : (
        <Button type="button" className="mt-5" onClick={run}>
          <Sparkles size={16} aria-hidden />
          {t('runAnalysis')}
        </Button>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-tas-lg border border-tas-bad bg-tas-bad/5 p-3.5 text-[13.5px] leading-[1.7] text-tas-bad"
        >
          <AlertTriangle size={15} aria-hidden className="mt-0.5 shrink-0" />
          <span>{t(`aiErrors.${error}` as 'aiErrors.upstream')}</span>
        </p>
      )}
    </Card>
  )
}
