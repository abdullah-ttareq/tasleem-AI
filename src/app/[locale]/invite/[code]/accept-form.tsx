'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Check } from 'lucide-react'
import { Button } from '@/components/ui'
import type { Locale } from '@/i18n/routing'
import { acceptInvite, type InviteState } from './actions'

export function AcceptForm({ code, locale }: { code: string; locale: Locale }) {
  const t = useTranslations('invite')
  const [state, formAction, pending] = useActionState<InviteState, FormData>(
    acceptInvite,
    {},
  )

  return (
    <form action={formAction} className="mt-6">
      <input type="hidden" name="code" value={code} />
      <input type="hidden" name="locale" value={locale} />

      <Button type="submit" variant="ok" size="lg" className="w-full" disabled={pending}>
        <Check size={17} aria-hidden />
        <span>{t('accept')}</span>
      </Button>

      {state.error && (
        <p role="alert" className="mt-3 flex items-start gap-2.5 text-[13.5px] text-tas-bad">
          <AlertTriangle size={15} aria-hidden className="mt-0.5 shrink-0" />
          <span>{t(`errors.${state.error}` as 'errors.unknown')}</span>
        </p>
      )}
    </form>
  )
}
