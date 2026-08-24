import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { KeyRound, Wallet } from 'lucide-react'
import { Badge, Card, EmptyState } from '@/components/ui'
import { Assistant } from '@/components/ask/assistant'
import { isLocale } from '@/i18n/routing'
import { createClient } from '@/lib/supabase/server'
import { getProjectRole } from '@/lib/auth/session'
import type {
  ChecklistItemRow,
  DocumentRow,
  OwnershipRow,
  ProjectRow,
} from '@/types/database'
import { ApproveButton } from './approve-button'

const CHECKLIST_KEYS = ['docs', 'cost', 'accounts', 'backup', 'support'] as const

export default async function ClientPortal({
  params,
}: {
  params: Promise<{ locale: string; projectId: string }>
}) {
  const { locale, projectId } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const role = await getProjectRole(projectId)
  const t = await getTranslations('portal')

  if (role !== 'client' && role !== 'seller') {
    return (
      <Card className="p-8">
        <EmptyState title={t('noAccess')} />
      </Card>
    )
  }

  const supabase = await createClient()

  const [{ data: project }, { data: ledger }, { data: checklist }, { data: documents }] =
    await Promise.all([
      supabase.from('projects').select('*').eq('id', projectId).maybeSingle<ProjectRow>(),
      supabase
        .from('ownership_ledger')
        .select('*')
        .eq('project_id', projectId)
        .order('name')
        .returns<OwnershipRow[]>(),
      supabase
        .from('checklist_items')
        .select('*')
        .eq('project_id', projectId)
        .order('sort_order')
        .returns<ChecklistItemRow[]>(),
      supabase
        .from('documents')
        .select('*')
        .eq('project_id', projectId)
        .in('audience', ['client', 'both'])
        .order('sort_order')
        .returns<DocumentRow[]>(),
    ])

  if (!project) notFound()

  const withCost = (ledger ?? []).filter(
    (row) => row.cost_monthly !== null || row.cost_label !== null,
  )
  const monthly = withCost.reduce((sum, row) => sum + Number(row.cost_monthly ?? 0), 0)

  const byKey = new Map((checklist ?? []).map((item) => [item.item_key, item]))

  return (
    <div className="flex flex-col gap-8 animate-tas-in">
      <header>
        <h1 className="font-head text-[26px] font-semibold text-tas-ink">
          {t('clientTitle')}
        </h1>
        <p className="mt-2 text-base text-tas-text-2">{project.name}</p>
      </header>

      {(documents?.length ?? 0) > 0 && (
        <section className="flex flex-col gap-4">
          {documents?.map((document) => (
            <Card key={document.id} className="p-6">
              <h2 className="text-[15px] font-semibold text-tas-ink">
                {document.title_i18n[locale]}
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-[1.9] whitespace-pre-line text-tas-ink-2">
                {document.body_i18n[locale]}
              </p>
            </Card>
          ))}
        </section>
      )}

      <section>
        <h2 className="mb-3.5 flex items-center gap-2.5 font-head text-[19px] font-semibold text-tas-ink">
          <Wallet size={18} aria-hidden />
          {t('monthlyCost')}
        </h2>
        <Card className="overflow-hidden">
          {/* A scan cannot discover what a subscription costs — only the
              seller knows. Listing service names beside blank prices
              would look like a broken feature, so say plainly that the
              cost is not recorded yet. */}
          {withCost.length === 0 ? (
            <EmptyState title={t('noCostsTitle')} body={t('noCostsBody')} />
          ) : (
            <>
              <ul>
                {withCost.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center gap-4 border-b border-tas-border-row px-5 py-4 last:border-b-0"
                  >
                    <span className="min-w-[180px] flex-1 text-[15px] font-medium text-tas-ink">
                      {row.name}
                    </span>
                    <span className="font-mono text-sm text-tas-text-2" dir="ltr">
                      {row.cost_label ?? `${Number(row.cost_monthly).toFixed(2)} ${row.currency}`}
                    </span>
                  </li>
                ))}
              </ul>
              {monthly > 0 && (
                <div className="flex items-center gap-3 bg-tas-bg px-5 py-4">
                  <span className="text-[15px] font-semibold text-tas-ink">
                    {t('monthlyCost')}
                  </span>
                  <span className="ms-auto font-mono text-[17px] text-tas-ink" dir="ltr">
                    {monthly.toFixed(2)} USD
                  </span>
                </div>
              )}
            </>
          )}
        </Card>
      </section>

      <section>
        <h2 className="mb-3.5 flex items-center gap-2.5 font-head text-[19px] font-semibold text-tas-ink">
          <KeyRound size={18} aria-hidden />
          {t('accounts')}
        </h2>
        <Card className="overflow-hidden">
          {(ledger?.length ?? 0) === 0 ? (
            <EmptyState title={t('accounts')} />
          ) : (
            <ul>
              {ledger?.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center gap-4 border-b border-tas-border-row px-5 py-4 last:border-b-0"
                >
                  <span className="min-w-[180px] flex-1 text-[15px] font-medium text-tas-ink">
                    {row.name}
                  </span>
                  <Badge tone={row.transferred_at ? 'ok' : 'bad'}>
                    {row.transferred_at ? t('inYourName') : t('stillDeveloper')}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section>
        <h2 className="mb-3.5 font-head text-[19px] font-semibold text-tas-ink">
          {t('approval')}
        </h2>
        <Card className="overflow-hidden">
          <ul>
            {CHECKLIST_KEYS.map((key) => {
              const item = byKey.get(key)
              return (
                <li
                  key={key}
                  className="flex flex-wrap items-center gap-4 border-b border-tas-border-row px-5 py-4 last:border-b-0"
                >
                  <span className="min-w-[240px] flex-1 text-[15px] leading-[1.7] text-tas-ink">
                    {t(`checklist.${key}`)}
                  </span>
                  {item?.approved_at ? (
                    <span className="flex -rotate-6 items-center gap-2 rounded-tas-lg border-[1.5px] border-tas-ok px-3 py-1.5 text-tas-ok animate-tas-stamp">
                      <span className="text-[12.5px] font-semibold">{t('approved')}</span>
                      <span className="font-mono text-[11px] opacity-85" dir="ltr">
                        {item.approved_at.slice(0, 10)}
                      </span>
                    </span>
                  ) : role === 'client' && item ? (
                    <ApproveButton itemId={item.id} projectId={projectId} locale={locale} />
                  ) : (
                    <Badge tone="warn">{t('approve')}</Badge>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      </section>

      <Assistant projectId={projectId} locale={locale} />
    </div>
  )
}
