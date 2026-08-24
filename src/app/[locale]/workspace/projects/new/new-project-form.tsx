'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle } from 'lucide-react'
import { Button, Card, Field, Input } from '@/components/ui'
import type { Locale } from '@/i18n/routing'
import { createProject, type FormState } from '../../actions'
import type { ClientRow } from '@/types/database'

export function NewProjectForm({
  locale,
  clients,
}: {
  locale: Locale
  clients: ClientRow[]
}) {
  const t = useTranslations('workspace')
  const [state, formAction, pending] = useActionState<FormState, FormData>(createProject, {})

  return (
    <Card className="max-w-[560px] p-6">
      <h1 className="mb-5 font-head text-xl font-semibold text-tas-ink">{t('newProject')}</h1>
      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <input type="hidden" name="locale" value={locale} />

        <Field label={t('projectName')} htmlFor="project-name">
          <Input id="project-name" name="name" required maxLength={200} />
        </Field>

        <Field label={t('client')} htmlFor="project-client">
          <select
            id="project-client"
            name="clientId"
            defaultValue=""
            className="h-12 w-full rounded-tas-lg border border-tas-border bg-tas-bg px-3.5 font-body text-[15px] text-tas-ink outline-none focus:border-tas-primary"
          >
            <option value="">{t('noClient')}</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label={t('supportEndsOn')} htmlFor="project-support">
          <Input id="project-support" name="supportEndsOn" type="date" />
        </Field>

        {state.error && (
          <p role="alert" className="flex items-start gap-2 text-[13px] text-tas-bad">
            <AlertTriangle size={14} aria-hidden className="mt-0.5 shrink-0" />
            <span>{t(`errors.${state.error}` as 'errors.invalid_input')}</span>
          </p>
        )}

        <Button type="submit" size="lg" disabled={pending}>
          {t('create')}
        </Button>
      </form>
    </Card>
  )
}
