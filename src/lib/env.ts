/**
 * Environment access, in one place.
 *
 * Rule: NEXT_PUBLIC_ means "visible to the world". Everything else is
 * server-only and throws if browser code ever reaches for it.
 * See docs/architecture.md §3.5.
 */

// Next.js inlines process.env.NEXT_PUBLIC_* at build time, so these must
// be referenced statically rather than through a computed key.
const publicTable: Record<string, string | undefined> = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
}

function readPublic(name: keyof typeof publicTable, fallback?: string): string {
  const value = publicTable[name] ?? fallback
  if (!value) {
    throw new Error(
      `Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`,
    )
  }
  return value
}

function readServer(name: string): string {
  if (typeof window !== 'undefined') {
    throw new Error(`${name} is server-only and must never be read in the browser.`)
  }
  const value = process.env[name]
  if (!value) {
    throw new Error(
      `Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`,
    )
  }
  return value
}

function readServerInt(name: string, fallback: number): number {
  if (typeof window !== 'undefined') {
    throw new Error(`${name} is server-only and must never be read in the browser.`)
  }
  const raw = process.env[name]
  if (!raw) return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

/** Safe to read anywhere. */
export const publicEnv = {
  get supabaseUrl() {
    return readPublic('NEXT_PUBLIC_SUPABASE_URL')
  },
  get supabaseAnonKey() {
    return readPublic('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  },
  /** Origin of the deployed app, no trailing slash. Invite links build on it. */
  get appUrl() {
    return readPublic('NEXT_PUBLIC_APP_URL', 'http://localhost:3000').replace(/\/$/, '')
  },
}

/** Server-only. Reading any of these in the browser throws. */
export const serverEnv = {
  get supabaseServiceRoleKey() {
    return readServer('SUPABASE_SERVICE_ROLE_KEY')
  },
  get groqApiKey() {
    return readServer('GROQ_API_KEY')
  },
  /** Never hard-code a model id — it is configuration, not code. */
  get groqModel() {
    return readServer('GROQ_MODEL')
  },
  /**
   * Secret mixed into invite code hashes.
   *
   * Falls back to the service role key so the platform works without a
   * second secret to manage. Set INVITE_CODE_PEPPER explicitly if you
   * ever rotate the Supabase key, since changing the pepper invalidates
   * every live invite.
   */
  get inviteCodePepper() {
    if (typeof window !== 'undefined') {
      throw new Error('INVITE_CODE_PEPPER is server-only.')
    }
    return process.env.INVITE_CODE_PEPPER || readServer('SUPABASE_SERVICE_ROLE_KEY')
  },
}

/** Server-only tunables, with sane defaults when unset. */
export const aiLimits = {
  /** Daily project analyses per user. */
  get analysesPerDay() {
    return readServerInt('AI_SCAN_LIMIT_PER_DAY', 3)
  },
  /** Daily assistant questions per user. */
  get questionsPerDay() {
    return readServerInt('AI_QUESTION_LIMIT_PER_DAY', 20)
  },
  /** Hard ceiling on characters sent to the model in one request. */
  get maxInputChars() {
    return readServerInt('AI_MAX_INPUT_CHARS', 24_000)
  },
  /**
   * Output ceiling for one request.
   *
   * Providers reserve this against a tokens-per-minute quota rather than
   * charging only what is used, so it must fit the tier. The default
   * leaves headroom under an 8000 TPM allowance.
   */
  get maxOutputTokens() {
    return readServerInt('AI_MAX_OUTPUT_TOKENS', 5_000)
  },
}

export function hasSupabaseConfig(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  )
}

/** Server-side check used to hide AI affordances when no key is configured. */
export function hasGroqConfig(): boolean {
  return Boolean(process.env.GROQ_API_KEY && process.env.GROQ_MODEL)
}
