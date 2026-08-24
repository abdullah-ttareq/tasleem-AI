import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { KeyRound, Plug, Route as RouteIcon, ScanLine } from 'lucide-react'
import { Badge, Card, EmptyState } from '@/components/ui'
import { ReadinessBar } from '@/components/project/readiness-bar'
import { isLocale, type Locale } from '@/i18n/routing'
import { createClient } from '@/lib/supabase/server'
import { hasGroqConfig } from '@/lib/env'
import type {
  ApiRouteRow,
  BlockerRow,
  DetectedServiceRow,
  EnvVarRow,
  InviteRow,
  OpenQuestionRow,
  OwnershipRow,
  ProjectRow,
  ReadinessSegmentRow,
  ScanRow,
} from '@/types/database'
import { ScanPanel } from './scan-panel'
import { AnalysisPanel } from './analysis-panel'
import { QuestionsPanel } from './questions-panel'
import { OwnershipPanel } from './ownership-panel'
import { InvitesPanel } from './invites-panel'

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ locale: string; projectId: string }>
}) {
  const { locale, projectId } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const supabase = await createClient()

  const { data: project } = await supabase
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .maybeSingle<ProjectRow>()

  if (!project) notFound()

  const [
    { data: scan },
    { data: services },
    { data: envVars },
    { data: routes },
    { data: segments },
    { data: blockers },
    { data: questions },
    { data: ledger },
    { data: invites },
  ] = await Promise.all([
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
      .from('readiness_segments')
      .select('*')
      .eq('project_id', projectId)
      .returns<ReadinessSegmentRow[]>(),
    supabase
      .from('blockers')
      .select('*')
      .eq('project_id', projectId)
      .is('resolved_at', null)
      .returns<BlockerRow[]>(),
    supabase
      .from('open_questions')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at')
      .returns<OpenQuestionRow[]>(),
    supabase
      .from('ownership_ledger')
      .select('*')
      .eq('project_id', projectId)
      .order('name')
      .returns<OwnershipRow[]>(),
    supabase
      .from('invites')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .returns<InviteRow[]>(),
  ])

  const t = await getTranslations('project')

  return (
    <div className="flex flex-col gap-6 animate-tas-in">
      <ProjectHeader project={project} locale={locale} segments={segments ?? []} blockers={blockers ?? []} />

      <div className="grid gap-6 tas-narrow:grid-cols-2">
        {!scan ? (
          <div className="tas-narrow:col-span-2">
            <ScanPanel projectId={projectId} />
          </div>
        ) : (
          <>
            <ScanPanel projectId={projectId} />
            <AnalysisPanel
              projectId={projectId}
              locale={locale}
              aiStatus={scan.ai_status}
              aiError={scan.ai_error}
              configured={hasGroqConfig()}
            />
          </>
        )}
      </div>

      {!scan ? (
        <Card>
          <EmptyState
            icon={<ScanLine size={22} aria-hidden />}
            title={t('noScanYet')}
            body={t('noScanYetBody')}
          />
        </Card>
      ) : (
        <>
          <Card className="p-6">
            <h2 className="mb-4 flex items-center gap-2.5 text-[15px] font-semibold text-tas-ink">
              <Plug size={17} aria-hidden />
              {t('servicesFound')}
              <span className="ms-auto font-mono text-xs text-tas-muted" dir="ltr">
                {services?.length ?? 0}
              </span>
            </h2>
            {(services?.length ?? 0) === 0 ? (
              <p className="text-sm text-tas-muted">{t('noScanYetBody')}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {services?.map((service) => (
                  <li
                    key={service.id}
                    className="rounded-tas-lg border border-tas-border-soft bg-tas-bg p-3.5"
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-sm font-semibold text-tas-ink">{service.name}</span>
                      <Badge tone="neutral">{service.category}</Badge>
                      <span className="ms-auto font-mono text-xs text-tas-muted" dir="ltr">
                        {service.evidence_path}:{service.evidence_line}
                      </span>
                    </div>
                    {service.summary_i18n && (
                      <p className="mt-2 text-[13.5px] leading-[1.8] text-tas-text-2">
                        {service.summary_i18n[locale as Locale]}
                      </p>
                    )}
                    {service.evidence_snippet && (
                      <pre
                        dir="ltr"
                        className="tas-scroll mt-2.5 overflow-x-auto rounded-tas-lg bg-tas-ink px-3 py-2 font-mono text-xs leading-relaxed text-tas-on-dark"
                      >
                        {service.evidence_snippet}
                      </pre>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="grid gap-6 tas-narrow:grid-cols-2">
            <Card className="p-6">
              <h2 className="mb-1.5 flex items-center gap-2.5 text-[15px] font-semibold text-tas-ink">
                <KeyRound size={17} aria-hidden />
                {t('envVars')}
                <span className="ms-auto font-mono text-xs text-tas-muted" dir="ltr">
                  {envVars?.length ?? 0}
                </span>
              </h2>
              <p className="mb-4 text-[13px] leading-[1.7] text-tas-ok">{t('envVarsNote')}</p>
              <ul className="flex flex-col gap-1.5">
                {envVars?.map((variable) => (
                  <li
                    key={variable.id}
                    className="flex flex-wrap items-center gap-2 border-b border-tas-border-row py-1.5 last:border-b-0"
                  >
                    <code className="font-mono text-[13px] text-tas-ink" dir="ltr">
                      {variable.name}
                    </code>
                    {variable.is_public ? (
                      <Badge tone="ok">{t('public')}</Badge>
                    ) : variable.is_sensitive ? (
                      <Badge tone="warn">{t('sensitive')}</Badge>
                    ) : null}
                    <span className="ms-auto font-mono text-[11px] text-tas-muted" dir="ltr">
                      {variable.found_in_path}
                      {variable.found_in_line ? `:${variable.found_in_line}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="p-6">
              <h2 className="mb-4 flex items-center gap-2.5 text-[15px] font-semibold text-tas-ink">
                <RouteIcon size={17} aria-hidden />
                {t('routes')}
                <span className="ms-auto font-mono text-xs text-tas-muted" dir="ltr">
                  {routes?.length ?? 0}
                </span>
              </h2>
              <ul className="flex flex-col gap-1.5">
                {routes?.map((route) => (
                  <li
                    key={route.id}
                    className="flex flex-wrap items-center gap-2.5 border-b border-tas-border-row py-1.5 last:border-b-0"
                  >
                    <Badge tone="neutral" mono>
                      {route.method}
                    </Badge>
                    <code className="font-mono text-[13px] text-tas-ink" dir="ltr">
                      {route.path}
                    </code>
                    {route.auth_mode && (
                      <span className="ms-auto text-xs text-tas-muted">{route.auth_mode}</span>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <QuestionsPanel
            projectId={projectId}
            locale={locale}
            questions={questions ?? []}
          />

          <OwnershipPanel projectId={projectId} locale={locale} ledger={ledger ?? []} />
        </>
      )}

      <InvitesPanel projectId={projectId} locale={locale} invites={invites ?? []} />
    </div>
  )
}

async function ProjectHeader({
  project,
  locale,
  segments,
  blockers,
}: {
  project: ProjectRow
  locale: Locale
  segments: ReadinessSegmentRow[]
  blockers: BlockerRow[]
}) {
  const t = await getTranslations('project')

  return (
    <section className="overflow-hidden rounded-tas-lg bg-tas-ink">
      <div className="flex flex-wrap items-center gap-3.5 border-b border-white/10 px-6 py-3 font-mono text-[11px] tracking-[0.16em] text-tas-muted-2">
        <span dir="ltr" className="text-tas-on-dark">
          {project.reference_code}
        </span>
        {project.rubric_version && (
          <span className="ms-auto" dir="ltr">
            {project.rubric_version}
          </span>
        )}
      </div>

      <div className="flex flex-wrap">
        <div className="min-w-[240px] flex-1 p-6">
          <h1 className="text-[22px] font-semibold text-tas-on-dark">{project.name}</h1>
          <p className="mt-3 flex items-center gap-2.5 text-[13.5px] text-tas-on-dark-2">
            <span
              aria-hidden
              className={`inline-block size-1.5 rounded-full ${
                project.readiness_status === 'ready' || project.readiness_status === 'approved'
                  ? 'bg-tas-ok'
                  : project.readiness_status === 'draft'
                    ? 'bg-tas-muted'
                    : 'bg-tas-warn'
              }`}
            />
            {t(`status.${project.readiness_status}`)}
          </p>
          {project.stack.length > 0 && (
            <p className="mt-3 font-mono text-xs text-tas-on-dark-2" dir="ltr">
              {project.stack.join(' · ')}
            </p>
          )}
        </div>

        <div className="min-w-[210px] border-s border-white/10 p-6">
          <p className="mb-3 font-mono text-[10.5px] tracking-[0.16em] text-tas-muted-2">
            {t('readiness')}
          </p>
          <p className="flex items-baseline gap-2">
            <span className="text-[56px] leading-none font-semibold tracking-tight text-tas-on-dark tabular-nums">
              {project.readiness_score}
            </span>
            <span className="font-mono text-[15px] text-tas-muted-2">/ 100</span>
          </p>
          <ReadinessBar
            score={project.readiness_score}
            label={t('readiness')}
            className="mt-4 w-[170px]"
          />
        </div>

        {segments.length > 0 && (
          <div className="min-w-[260px] flex-1 border-s border-white/10 p-6">
            <p className="mb-3 font-mono text-[10.5px] tracking-[0.16em] text-tas-muted-2">
              {t('scoreBreakdown')}
            </p>
            <ul className="flex flex-col gap-2">
              {segments.map((segment) => (
                <li key={segment.id} className="flex items-center gap-3 text-[13px]">
                  <span className="flex-1 text-tas-on-dark-2">
                    {t(`segments.${segment.segment_key}` as 'segments.documentation')}
                  </span>
                  <span className="font-mono tabular-nums text-tas-on-dark" dir="ltr">
                    {segment.score}
                  </span>
                  <span className="font-mono text-[11px] text-tas-muted-2" dir="ltr">
                    ×{segment.weight}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {blockers.length > 0 && (
        <div className="border-t border-white/10 px-6 py-4">
          <p className="mb-2.5 font-mono text-[10.5px] tracking-[0.16em] text-tas-muted-2">
            {t('blockers')}
          </p>
          <ul className="flex flex-col gap-2">
            {blockers.map((blocker) => (
              <li key={blocker.id} className="flex items-center gap-3 text-[13.5px]">
                <span
                  aria-hidden
                  className={`inline-block size-1.5 shrink-0 rounded-full ${
                    blocker.severity === 'critical' ? 'bg-tas-bad' : 'bg-tas-warn'
                  }`}
                />
                <span className="flex-1 text-tas-on-dark">
                  {t(`blockerNames.${blocker.blocker_key}` as 'blockerNames.owner_unknown')}
                </span>
                <span
                  className={`text-xs ${
                    blocker.severity === 'critical' ? 'text-tas-bad' : 'text-tas-warn'
                  }`}
                >
                  {blocker.severity === 'critical' ? t('critical') : t('warn')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <span className="sr-only">{locale}</span>
    </section>
  )
}
