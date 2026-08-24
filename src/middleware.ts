import createIntlMiddleware from 'next-intl/middleware'
import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { routing } from '@/i18n/routing'

const handleI18n = createIntlMiddleware(routing)

/** Paths that require a session. Everything else is public. */
const PROTECTED = ['/workspace', '/p/']

function needsAuth(pathname: string): boolean {
  // Strip the locale segment before matching.
  const withoutLocale = pathname.replace(/^\/(ar|en)(?=\/|$)/, '')
  return PROTECTED.some((prefix) => withoutLocale.startsWith(prefix))
}

/**
 * Resolves the locale, refreshes the Supabase session, and turns away
 * signed-out visitors from private routes.
 *
 * This is the first of three gates. Layouts check again, and RLS refuses
 * the data regardless — middleware alone is never the security boundary.
 */
export async function middleware(request: NextRequest) {
  const response = handleI18n(request)

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return response

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options)
        }
      },
    },
  })

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user && needsAuth(request.nextUrl.pathname)) {
    const locale = request.nextUrl.pathname.split('/')[1] || routing.defaultLocale
    const login = new URL(`/${locale}/login`, request.url)
    login.searchParams.set('next', request.nextUrl.pathname)
    return NextResponse.redirect(login)
  }

  return response
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\..*).*)'],
}
