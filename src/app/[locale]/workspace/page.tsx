import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { FolderGit2, Plus } from 'lucide-react'
import { Badge, Card, EmptyState } from '@/components/ui'
import { ReadinessBar, toneForScore } from '@/components/project/readiness-bar'
import { Link, isLocale } from '@/i18n/routing'
import { createClient } from '@/lib/supabase/server'
import type { ProjectRow } from '@/types/database'

export default async function WorkspaceHome({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const t = await getTranslations('workspace')
  const tp = await getTranslations('project')

  const supabase = await createClient()
  const { data } = await supabase
    .from('projects')
    .select('*')
    .order('created_at', { ascending: false })
    .returns<ProjectRow[]>()

  const projects = data ?? []
  const ready = projects.filter((p) => p.readiness_status === 'ready' || p.readiness_status === 'approved').length
  const blocked = projects.filter((p) => p.readiness_status === 'needs_action').length

  return (
    <div className="flex flex-col gap-7 animate-tas-in">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-head text-2xl font-semibold text-tas-ink">{t('homeTitle')}</h1>
          <p className="mt-1.5 text-sm text-tas-text-2">{t('homeLead')}</p>
        </div>
        <Link
          href="/workspace/projects/new"
          className="inline-flex h-10 items-center gap-2 rounded-tas-lg bg-tas-primary px-4 text-sm font-semibold text-white no-underline hover:bg-tas-primary-hover hover:no-underline"
        >
          <Plus size={16} aria-hidden />
          {t('newProject')}
        </Link>
      </div>

      <div className="grid gap-3.5 tas-mobile:grid-cols-3">
        {[
          { label: t('statProjects'), value: projects.length, tone: 'neutral' as const },
          { label: t('statReady'), value: ready, tone: 'ok' as const },
          { label: t('statBlocked'), value: blocked, tone: 'bad' as const },
        ].map((stat) => (
          <Card key={stat.label} className="p-5">
            <p className="font-mono text-[44px] leading-none font-semibold tabular-nums" dir="ltr">
              {stat.value}
            </p>
            <p className="mt-2.5 text-[13.5px] text-tas-muted">{stat.label}</p>
          </Card>
        ))}
      </div>

      {projects.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FolderGit2 size={22} aria-hidden />}
            title={t('noProjects')}
            body={t('noProjectsBody')}
            action={
              <Link
                href="/workspace/projects/new"
                className="mt-1 inline-flex h-11 items-center gap-2 rounded-tas-lg bg-tas-primary px-4 text-sm font-semibold text-white no-underline hover:bg-tas-primary-hover hover:no-underline"
              >
                <Plus size={16} aria-hidden />
                {t('newProject')}
              </Link>
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul>
            {projects.map((project) => (
              <li key={project.id} className="border-b border-tas-border-row last:border-b-0">
                <Link
                  href={`/workspace/projects/${project.id}`}
                  className="flex flex-wrap items-center gap-4 px-5 py-4 no-underline transition-colors hover:bg-tas-bg hover:no-underline"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-tas-ink">
                      {project.name}
                    </p>
                    <p className="mt-1 font-mono text-xs text-tas-muted" dir="ltr">
                      {project.reference_code}
                    </p>
                  </div>
                  <div className="w-full tas-mobile:w-40">
                    <div className="mb-1.5 flex items-baseline gap-2">
                      <span className="font-mono text-sm tabular-nums text-tas-ink" dir="ltr">
                        {project.readiness_score}
                      </span>
                      <span className="text-xs text-tas-muted">/100</span>
                    </div>
                    <ReadinessBar score={project.readiness_score} label={tp('readiness')} />
                  </div>
                  <Badge tone={project.readiness_status === 'draft' ? 'neutral' : toneForScore(project.readiness_score)}>
                    {tp(`status.${project.readiness_status}`)}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
