'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { publicEnv } from '@/lib/env'
import { defaultLocale, isLocale } from '@/i18n/routing'

/**
 * Auth actions.
 *
 * Every field is validated on the server. The browser's version of these
 * rules is a convenience, not the enforcement point.
 */

export type AuthState = {
  error?: string
  notice?: string
}

const localeField = z
  .string()
  .transform((value) => (isLocale(value) ? value : defaultLocale))

const signUpSchema = z.object({
  fullName: z.string().trim().min(2, 'name_too_short').max(120),
  organizationName: z.string().trim().max(200).optional(),
  email: z.string().trim().email('email_invalid').max(320),
  password: z.string().min(8, 'password_too_short').max(200),
  locale: localeField,
})

const signInSchema = z.object({
  email: z.string().trim().email('email_invalid').max(320),
  password: z.string().min(1, 'password_required').max(200),
  locale: localeField,
})

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'invalid_input'
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signUpSchema.safeParse({
    fullName: formData.get('fullName'),
    organizationName: formData.get('organizationName'),
    email: formData.get('email'),
    password: formData.get('password'),
    locale: formData.get('locale'),
  })

  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const { fullName, organizationName, email, password, locale } = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Read by the provisioning trigger to build the profile and workspace.
      data: {
        full_name: fullName,
        organization_name: organizationName || fullName,
        locale,
      },
      emailRedirectTo: `${publicEnv.appUrl}/${locale}/auth/callback`,
    },
  })

  if (error) {
    // Map the causes a user can actually act on. Anything else stays
    // generic, because upstream messages can leak internals.
    const message = error.message.toLowerCase()
    if (message.includes('already') || message.includes('registered')) {
      return { error: 'email_taken' }
    }
    if (message.includes('invalid') && message.includes('email')) {
      return { error: 'email_rejected' }
    }
    if (message.includes('rate limit') || error.status === 429) {
      return { error: 'rate_limited' }
    }
    if (message.includes('password')) return { error: 'password_weak' }
    return { error: 'signup_failed' }
  }

  // When email confirmation is enabled Supabase returns no session.
  if (!data.session) return { notice: 'confirm_email' }

  revalidatePath('/', 'layout')
  redirect(`/${locale}/workspace`)
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signInSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
    locale: formData.get('locale'),
  })

  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const { email, password, locale } = parsed.data
  const supabase = await createClient()

  const { error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) {
    // An unconfirmed account is a state the user can fix, so it gets its
    // own message. Wrong password and unknown account deliberately share
    // one: distinguishing them tells an attacker which emails exist.
    if (error.message.toLowerCase().includes('confirm')) {
      return { error: 'email_not_confirmed' }
    }
    return { error: 'invalid_credentials' }
  }

  revalidatePath('/', 'layout')

  const next = formData.get('next')
  if (typeof next === 'string' && next.startsWith('/') && !next.startsWith('//')) {
    redirect(next)
  }
  redirect(`/${locale}/workspace`)
}

export async function signOut(formData: FormData): Promise<void> {
  const localeValue = formData.get('locale')
  const locale = isLocale(localeValue) ? localeValue : defaultLocale

  const supabase = await createClient()
  await supabase.auth.signOut()

  revalidatePath('/', 'layout')
  redirect(`/${locale}`)
}
