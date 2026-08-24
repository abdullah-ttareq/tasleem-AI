import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { MessageCircleQuestion } from 'lucide-react'
import { Badge, Card, EmptyState } from '@/components/ui'
import { Link, isLocale } from '@/i18n/routing'
import { createClient } from '@/lib/supabase/server'
import type { OpenQuestionRow, ProjectRow } from '@/types/database'

export default async function QuestionsPage({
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
  const { data: questions } = await supabase
    .from('open_questions')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .returns<OpenQuestionRow[]>()

  const { data: projects } = await supabase
    .from('projects')
    .select('id, name')
    .returns<Pick<ProjectRow, 'id' | 'name'>[]>()

  const names = new Map((projects ?? []).map((project) => [project.id, project.name]))

  return (
    <div className="flex flex-col gap-5 animate-tas-in">
      <h1 className="font-head text-2xl font-semibold text-tas-ink">{t('questionsTitle')}</h1>

      {(questions?.length ?? 0) === 0 ? (
        <Card>
          <EmptyState
            icon={<MessageCircleQuestion size={22} aria-hidden />}
            title={t('noQuestions')}
            body={t('noQuestionsBody')}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul>
            {questions?.map((question) => (
              <li
                key={question.id}
                className="border-b border-tas-border-row px-5 py-4 last:border-b-0"
              >
                <p className="text-[15px] leading-[1.8] text-tas-ink">
                  {question.question_i18n[locale]}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-3">
                  <Badge tone={question.kind === 'escalation' ? 'warn' : 'neutral'}>
                    {question.kind === 'escalation' ? tp('tabs.assistant') : tp('tabs.questions')}
                  </Badge>
                  <Link
                    href={`/workspace/projects/${question.project_id}`}
                    className="text-[13px] text-tas-primary"
                  >
                    {names.get(question.project_id) ?? question.project_id.slice(0, 8)}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
