'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui'
import type { Locale } from '@/i18n/routing'
import { approveItem, type ApproveState } from './approve-actions'

export function ApproveButton({
  itemId,
  projectId,
  locale,
}: {
  itemId: string
  projectId: string
  locale: Locale
}) {
  const t = useTranslations('portal')
  const [state, formAction, pending] = useActionState<ApproveState, FormData>(
    approveItem,
    {},
  )

  return (
    <form action={formAction}>
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="locale" value={locale} />
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>
        <Check size={15} aria-hidden />
        {t('approve')}
      </Button>
      {state.error && (
        <span role="alert" className="ms-2 text-[12px] text-tas-bad">
          {t('noAccess')}
        </span>
      )}
    </form>
  )
}
