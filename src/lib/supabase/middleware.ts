import { createServerClient, type CookieOptions } from '@supabase/ssr'
import type { NextRequest, NextResponse } from 'next/server'
import { publicEnv } from '@/lib/env'

/**
 * Refreshes the auth session on every request and mirrors the updated
 * cookies onto the outgoing response.
 *
 * Route protection lands in phase 1; this only keeps the session alive.
 */
export function attachSupabaseSession(request: NextRequest, response: NextResponse) {
  const client = createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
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

  return client
}
