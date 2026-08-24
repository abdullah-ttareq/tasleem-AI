'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle } from 'lucide-react'
import { Button, Card, Field, Input } from '@/components/ui'
import type { Locale } from '@/i18n/routing'
import { saveSettings, type FormState } from '../actions'
import type { OrganizationRow } from '@/types/database'

export function SettingsForm({
  locale,
  organization,
}: {
  locale: Locale
  organization: OrganizationRow
}) {
  const t = useTranslations('workspace')
  const common = useTranslations('common')
  const [state, formAction, pending] = useActionState<FormState, FormData>(saveSettings, {})

  return (
    <Card className="max-w-[560px] p-6">
      <h1 className="mb-5 font-head text-xl font-semibold text-tas-ink">
        {t('settingsTitle')}
      </h1>
      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <input type="hidden" name="locale" value={locale} />

        <Field label={t('agencyName')} htmlFor="org-name">
          <Input id="org-name" name="name" defaultValue={organization.name} required />
        </Field>

        <Field label={t('supportEmail')} htmlFor="org-email">
          <Input
            id="org-email"
            name="supportEmail"
            type="email"
            mono
            defaultValue={organization.support_email ?? ''}
          />
        </Field>

        <Field label={t('defaultSupportDays')} htmlFor="org-days">
          <Input
            id="org-days"
            name="defaultSupportDays"
            type="number"
            min={1}
            max={3650}
            defaultValue={organization.default_support_days}
          />
        </Field>

        {state.error && (
          <p role="alert" className="flex items-start gap-2 text-[13px] text-tas-bad">
            <AlertTriangle size={14} aria-hidden className="mt-0.5 shrink-0" />
            <span>{t(`errors.${state.error}` as 'errors.invalid_input')}</span>
          </p>
        )}
        {state.ok && (
          <p role="status" className="text-[13px] text-tas-ok">
            {t('saved')}
          </p>
        )}

        <Button type="submit" disabled={pending}>
          {common('save')}
        </Button>
      </form>
    </Card>
  )
}
