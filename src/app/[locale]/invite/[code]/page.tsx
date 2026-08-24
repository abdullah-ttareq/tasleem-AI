import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { AlertTriangle, TicketCheck } from 'lucide-react'
import { Card } from '@/components/ui'
import { PageHeader } from '@/components/layout'
import { Link, isLocale } from '@/i18n/routing'
import { getViewer } from '@/lib/auth/session'
import { previewInvite } from './actions'
import { AcceptForm } from './accept-form'

export default async function InvitePage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>
}) {
  const { locale, code } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const t = await getTranslations('invite')
  const preview = await previewInvite(decodeURIComponent(code))
  const viewer = await getViewer()

  return (
    <div className="flex min-h-screen flex-col bg-tas-bg">
      <PageHeader />
      <main id="content" className="flex flex-1 items-center justify-center px-4 py-10">
        <Card accent="ok" className="w-full max-w-[520px] animate-tas-in p-7">
          <div className="mb-6 flex items-center gap-3">
            <span
              aria-hidden
              className="flex size-11 items-center justify-center rounded-tas-md border border-tas-border bg-tas-bg text-tas-ok"
            >
              <TicketCheck size={22} />
            </span>
            <div>
              <h1 className="font-head text-[19px] font-semibold text-tas-ink">{t('title')}</h1>
              <p className="mt-0.5 text-[13px] text-tas-muted">{t('sub')}</p>
            </div>
          </div>

          {!preview.ok ? (
            <p
              role="alert"
              className="flex items-start gap-2.5 rounded-tas-lg border border-tas-bad bg-tas-bad/5 p-4 text-[13.5px] leading-[1.7] text-tas-bad"
            >
              <AlertTriangle size={16} aria-hidden className="mt-0.5 shrink-0" />
              <span>{t(`errors.${preview.error}` as 'errors.unknown')}</span>
            </p>
          ) : (
            <>
              <dl className="flex flex-col gap-3.5 border-t border-dashed border-tas-border pt-5">
                <Row label={t('project')} value={preview.projectName} />
                <Row
                  label={t('role')}
                  value={
                    preview.role === 'technician' ? t('roleTechnician') : t('roleClient')
                  }
                />
                <Row
                  label={t('expires')}
                  value={preview.expiresAt.slice(0, 10)}
                  mono
                  tone="warn"
                />
              </dl>

              {viewer ? (
                <AcceptForm code={decodeURIComponent(code)} locale={locale} />
              ) : (
                <div className="mt-6">
                  <p className="mb-3 text-[13.5px] text-tas-text-2">{t('signInFirst')}</p>
                  <Link
                    href={`/login?next=${encodeURIComponent(`/${locale}/invite/${code}`)}`}
                    className="inline-flex h-12 items-center justify-center rounded-tas-lg bg-tas-ok px-5 text-[15px] font-semibold text-white no-underline hover:bg-tas-ok-hover hover:no-underline"
                  >
                    {t('accept')}
                  </Link>
                </div>
              )}
            </>
          )}
        </Card>
      </main>
    </div>
  )
}

function Row({
  label,
  value,
  mono = false,
  tone,
}: {
  label: string
  value: string
  mono?: boolean
  tone?: 'warn'
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-3.5">
      <dt className="w-[120px] shrink-0 text-[13.5px] text-tas-muted">{label}</dt>
      <dd
        dir={mono ? 'ltr' : undefined}
        className={`text-[15px] font-medium ${mono ? 'font-mono' : ''} ${
          tone === 'warn' ? 'text-tas-warn' : 'text-tas-ink'
        }`}
      >
        {value}
      </dd>
    </div>
  )
}
