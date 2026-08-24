import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { defaultLocale, isLocale } from '@/i18n/routing'

/**
 * Email confirmation lands here.
 *
 * Exchanges the one-time code for a session, then sends the user into
 * their workspace.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale: raw } = await params
  const locale = isLocale(raw) ? raw : defaultLocale

  const code = request.nextUrl.searchParams.get('code')
  if (!code) {
    return NextResponse.redirect(new URL(`/${locale}/login`, request.url))
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    return NextResponse.redirect(new URL(`/${locale}/login`, request.url))
  }

  return NextResponse.redirect(new URL(`/${locale}/workspace`, request.url))
}
