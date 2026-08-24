'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { CheckCircle2, KeyRound } from 'lucide-react'
import { Badge, Button, Card, EmptyState } from '@/components/ui'
import type { Locale } from '@/i18n/routing'
import { confirmTransfer, type ActionState } from './actions'
import type { OwnershipRow } from '@/types/database'

/**
 * The ownership ledger.
 *
 * Confirming a transfer records an attestation with a timestamp and an
 * actor. The platform does not perform the transfer itself.
 */
export function OwnershipPanel({
  projectId,
  locale,
  ledger,
}: {
  projectId: string
  locale: Locale
  ledger: OwnershipRow[]
}) {
  const t = useTranslations('project')

  return (
    <Card className="p-6">
      <h2 className="mb-4 flex items-center gap-2.5 text-[15px] font-semibold text-tas-ink">
        <KeyRound size={17} aria-hidden />
        {t('ownership')}
        <span className="ms-auto font-mono text-xs text-tas-muted" dir="ltr">
          {ledger.filter((row) => row.transferred_at).length}/{ledger.length}
        </span>
      </h2>

      {ledger.length === 0 ? (
        <EmptyState title={t('noScanYet')} body={t('noScanYetBody')} />
      ) : (
        <ul className="flex flex-col">
          {ledger.map((row) => (
            <LedgerRow key={row.id} row={row} projectId={projectId} locale={locale} />
          ))}
        </ul>
      )}
    </Card>
  )
}

function LedgerRow({
  row,
  projectId,
  locale,
}: {
  row: OwnershipRow
  projectId: string
  locale: Locale
}) {
  const t = useTranslations('project')
  const [, formAction, busy] = useActionState<ActionState, FormData>(confirmTransfer, {})
  const transferred = row.transferred_at !== null

  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-tas-border-row py-3.5 last:border-b-0">
      <span className="min-w-[160px] flex-1 text-sm font-medium text-tas-ink">{row.name}</span>

      <Badge tone={transferred ? 'ok' : 'bad'}>
        {t('owner')}: {transferred ? t('clientOwner') : t('developer')}
      </Badge>

      {transferred ? (
        <span className="flex items-center gap-2 text-[13px] text-tas-ok">
          <CheckCircle2 size={15} aria-hidden />
          {t('transferred')}
        </span>
      ) : (
        <form action={formAction}>
          <input type="hidden" name="ledgerId" value={row.id} />
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="locale" value={locale} />
          <Button type="submit" variant="secondary" size="sm" disabled={busy}>
            {t('confirmTransfer')}
          </Button>
        </form>
      )}
    </li>
  )
}
