'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Building2, Plus } from 'lucide-react'
import { Button, Card, EmptyState, Field, Input } from '@/components/ui'
import type { Locale } from '@/i18n/routing'
import { createClientRecord, type FormState } from '../actions'
import type { ClientRow } from '@/types/database'

export function ClientsView({
  locale,
  clients,
}: {
  locale: Locale
  clients: ClientRow[]
}) {
  const t = useTranslations('workspace')
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    createClientRecord,
    {},
  )

  return (
    <div className="grid gap-6 tas-narrow:grid-cols-[1fr_360px]">
      <section>
        <h1 className="mb-4 font-head text-2xl font-semibold text-tas-ink">
          {t('clientsTitle')}
        </h1>

        {clients.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Building2 size={22} aria-hidden />}
              title={t('noClients')}
              body={t('noClientsBody')}
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <ul>
              {clients.map((client) => (
                <li
                  key={client.id}
                  className="flex flex-wrap items-center gap-4 border-b border-tas-border-row px-5 py-4 last:border-b-0"
                >
                  <span
                    aria-hidden
                    className="flex size-9 items-center justify-center rounded-tas-lg border border-tas-border bg-tas-bg text-sm"
                  >
                    {client.name.trim().charAt(0)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-tas-ink">
                      {client.name}
                    </p>
                    {client.contact_name && (
                      <p className="mt-0.5 truncate text-[13px] text-tas-muted">
                        {client.contact_name}
                      </p>
                    )}
                  </div>
                  {client.contact_email && (
                    <span className="font-mono text-xs text-tas-muted" dir="ltr">
                      {client.contact_email}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      <Card className="h-fit p-5">
        <h2 className="mb-4 flex items-center gap-2 text-[15px] font-semibold text-tas-ink">
          <Plus size={16} aria-hidden />
          {t('newClient')}
        </h2>
        <form action={formAction} className="flex flex-col gap-4" noValidate>
          <input type="hidden" name="locale" value={locale} />
          <Field label={t('clientName')} htmlFor="client-name">
            <Input id="client-name" name="name" required maxLength={200} />
          </Field>
          <Field label={t('contactName')} htmlFor="client-contact">
            <Input id="client-contact" name="contactName" maxLength={200} />
          </Field>
          <Field label={t('contactEmail')} htmlFor="client-email">
            <Input id="client-email" name="contactEmail" type="email" mono maxLength={320} />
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
            {t('create')}
          </Button>
        </form>
      </Card>
    </div>
  )
}
