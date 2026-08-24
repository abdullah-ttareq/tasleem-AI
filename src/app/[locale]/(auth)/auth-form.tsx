'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, ArrowLeft, ArrowRight, MailCheck } from 'lucide-react'
import { Button, Field, Input } from '@/components/ui'
import { Link, type Locale } from '@/i18n/routing'
import { signIn, signUp, type AuthState } from './actions'

type Mode = 'sign-in' | 'sign-up'

export function AuthForm({
  mode,
  locale,
  next,
}: {
  mode: Mode
  locale: Locale
  next?: string
}) {
  const t = useTranslations('auth')
  const action = mode === 'sign-in' ? signIn : signUp
  const [state, formAction, pending] = useActionState<AuthState, FormData>(action, {})

  const Forward = locale === 'ar' ? ArrowLeft : ArrowRight

  if (state.notice === 'confirm_email') {
    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-tas-lg border border-tas-ok bg-tas-ok/5 p-4"
      >
        <MailCheck size={18} aria-hidden className="mt-0.5 shrink-0 text-tas-ok" />
        <p className="text-sm leading-[1.8] text-tas-ink-2">{t('confirmEmail')}</p>
      </div>
    )
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {next && <input type="hidden" name="next" value={next} />}

      {mode === 'sign-up' && (
        <>
          <Field label={t('fullName')} htmlFor="fullName">
            <Input id="fullName" name="fullName" autoComplete="name" required />
          </Field>
          <Field
            label={t('organizationName')}
            htmlFor="organizationName"
            hint={t('organizationHint')}
          >
            <Input id="organizationName" name="organizationName" autoComplete="organization" />
          </Field>
        </>
      )}

      <Field label={t('email')} htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" mono required />
      </Field>

      <Field
        label={t('password')}
        htmlFor="password"
        hint={mode === 'sign-up' ? t('passwordHint') : undefined}
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
          required
        />
      </Field>

      {state.error && (
        <p
          role="alert"
          className="flex items-start gap-2.5 text-[13.5px] leading-[1.7] text-tas-bad"
        >
          <AlertTriangle size={15} aria-hidden className="mt-0.5 shrink-0" />
          <span>{t(`errors.${state.error}` as 'errors.invalid_input')}</span>
        </p>
      )}

      <Button type="submit" size="lg" disabled={pending}>
        <span>{mode === 'sign-in' ? t('signIn') : t('signUp')}</span>
        {!pending && <Forward size={17} aria-hidden />}
      </Button>

      <p className="text-[13.5px] text-tas-muted">
        {mode === 'sign-in' ? t('noAccount') : t('hasAccount')}{' '}
        <Link href={mode === 'sign-in' ? '/signup' : '/login'} className="text-tas-primary">
          {mode === 'sign-in' ? t('createOne') : t('signInInstead')}
        </Link>
      </p>
    </form>
  )
}
