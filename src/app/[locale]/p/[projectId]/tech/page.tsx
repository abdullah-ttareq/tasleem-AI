import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { KeyRound, Plug, Route as RouteIcon, Terminal } from 'lucide-react'
import { Badge, Card, EmptyState } from '@/components/ui'
import { Assistant } from '@/components/ask/assistant'
import { isLocale } from '@/i18n/routing'
import { createClient } from '@/lib/supabase/server'
import { getProjectRole } from '@/lib/auth/session'
import type {
  ApiRouteRow,
  DetectedServiceRow,
  DocumentRow,
  EnvVarRow,
  ProjectRow,
  ScanRow,
} from '@/types/database'

export default async function TechPortal({
  params,
}: {
  params: Promise<{ locale: string; projectId: string }>
}) {
  const { locale, projectId } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const role = await getProjectRole(projectId)
  const t = await getTranslations('portal')
  const tp = await getTranslations('project')

  if (role !== 'technician' && role !== 'seller') {
    return (
      <Card className="p-8">
        <EmptyState title={t('noAccess')} />
      </Card>
    )
  }

  const supabase = await createClient()

  const [
    { data: project },
    { data: scan },
    { data: services },
    { data: envVars },
    { data: routes },
    { data: documents },
  ] = await Promise.all([
    supabase.from('projects').select('*').eq('id', projectId).maybeSingle<ProjectRow>(),
    supabase
      .from('scans')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<ScanRow>(),
    supabase
      .from('detected_services')
      .select('*')
      .eq('project_id', projectId)
      .order('name')
      .returns<DetectedServiceRow[]>(),
    supabase
      .from('env_vars')
      .select('*')
      .eq('project_id', projectId)
      .order('name')
      .returns<EnvVarRow[]>(),
    supabase
      .from('api_routes')
      .select('*')
      .eq('project_id', projectId)
      .order('path')
      .returns<ApiRouteRow[]>(),
    supabase
      .from('documents')
      .select('*')
      .eq('project_id', projectId)
      .in('audience', ['technician', 'both'])
      .order('sort_order')
      .returns<DocumentRow[]>(),
  ])

  if (!project) notFound()

  return (
    <div className="flex flex-col gap-8 animate-tas-in">
      <header>
        <h1 className="font-head text-[26px] font-semibold text-tas-ink">{t('techTitle')}</h1>
        <p className="mt-2 text-base text-tas-text-2">{project.name}</p>
        {project.stack.length > 0 && (
          <p className="mt-2 font-mono text-xs text-tas-muted" dir="ltr">
            {project.stack.join(' · ')}
          </p>
        )}
      </header>

      {!scan ? (
        <Card>
          <EmptyState title={tp('noScanYet')} body={tp('noScanYetBody')} />
        </Card>
      ) : (
        <>
          <div className="grid gap-3.5 tas-mobile:grid-cols-3">
            {[
              { label: tp('filesRead'), value: scan.files_scanned },
              { label: tp('servicesFound'), value: services?.length ?? 0 },
              { label: tp('routes'), value: routes?.length ?? 0 },
            ].map((stat) => (
              <Card key={stat.label} className="p-5">
                <p className="font-mono text-[22px] font-semibold tabular-nums" dir="ltr">
                  {stat.value}
                </p>
                <p className="mt-2 text-[13.5px] text-tas-muted">{stat.label}</p>
              </Card>
            ))}
          </div>

          {(documents?.length ?? 0) > 0 && (
            <section className="flex flex-col gap-4">
              <h2 className="flex items-center gap-2.5 font-head text-[19px] font-semibold text-tas-ink">
                <Terminal size={18} aria-hidden />
                {t('techTabs.run')}
              </h2>
              {documents?.map((document) => (
                <Card key={document.id} className="p-6">
                  <h3 className="text-[15px] font-semibold text-tas-ink">
                    {document.title_i18n[locale]}
                  </h3>
                  <p className="mt-2.5 text-[14.5px] leading-[1.9] whitespace-pre-line text-tas-ink-2">
                    {document.body_i18n[locale]}
                  </p>
                </Card>
              ))}
            </section>
          )}

          <section>
            <h2 className="mb-3.5 flex items-center gap-2.5 font-head text-[19px] font-semibold text-tas-ink">
              <Plug size={18} aria-hidden />
              {tp('servicesFound')}
            </h2>
            <Card className="overflow-hidden">
              <ul>
                {services?.map((service) => (
                  <li
                    key={service.id}
                    className="border-b border-tas-border-row px-5 py-4 last:border-b-0"
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[15px] font-medium text-tas-ink">
                        {service.name}
                      </span>
                      <Badge tone="neutral">{service.category}</Badge>
                      <span className="ms-auto font-mono text-xs text-tas-muted" dir="ltr">
                        {service.evidence_path}:{service.evidence_line}
                      </span>
                    </div>
                    {service.summary_i18n && (
                      <p className="mt-2 text-[13.5px] leading-[1.8] text-tas-text-2">
                        {service.summary_i18n[locale]}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          <div className="grid gap-6 tas-narrow:grid-cols-2">
            <section>
              <h2 className="mb-3.5 flex items-center gap-2.5 font-head text-[19px] font-semibold text-tas-ink">
                <KeyRound size={18} aria-hidden />
                {t('techTabs.env')}
              </h2>
              <Card className="p-5">
                <p className="mb-3.5 text-[13px] leading-[1.7] text-tas-ok">
                  {tp('envVarsNote')}
                </p>
                <pre
                  dir="ltr"
                  className="tas-scroll overflow-x-auto rounded-tas-lg bg-tas-ink p-4 font-mono text-[13px] leading-[2] text-tas-on-dark"
                >
                  {(envVars ?? []).map((variable) => variable.name).join('\n') || '—'}
                </pre>
              </Card>
            </section>

            <section>
              <h2 className="mb-3.5 flex items-center gap-2.5 font-head text-[19px] font-semibold text-tas-ink">
                <RouteIcon size={18} aria-hidden />
                {t('techTabs.apis')}
              </h2>
              <Card className="overflow-hidden">
                <ul>
                  {routes?.map((route) => (
                    <li
                      key={route.id}
                      className="flex flex-wrap items-center gap-2.5 border-b border-tas-border-row px-5 py-3 last:border-b-0"
                    >
                      <Badge tone="neutral" mono>
                        {route.method}
                      </Badge>
                      <code className="font-mono text-[13px] text-tas-ink" dir="ltr">
                        {route.path}
                      </code>
                      {route.auth_mode && (
                        <span className="ms-auto text-xs text-tas-muted">
                          {route.auth_mode}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          </div>
        </>
      )}

      <Assistant projectId={projectId} locale={locale} />
    </div>
  )
}
