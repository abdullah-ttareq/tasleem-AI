import { fileName } from '../guards'
import type { DetectedService, ScanFile, ServiceCategory } from '../types'

/**
 * Signatures for external services, matched against real file content.
 *
 * Every hit records the file and line where it was found. A service with
 * no evidence coordinates is not reported — the whole product rests on
 * being able to point at the line.
 */
type Signature = {
  serviceKey: string
  name: string
  category: ServiceCategory
  /** Matched against file content. Any hit proves the dependency. */
  patterns: RegExp[]
  /**
   * Matched against the file path.
   *
   * Some services are proven by a file simply existing — `vercel.json`
   * is the evidence, whatever is inside it. Content patterns alone miss
   * every presence-based platform.
   */
  pathPatterns?: RegExp[]
}

const SIGNATURES: Signature[] = [
  {
    serviceKey: 'supabase',
    name: 'Supabase',
    category: 'database',
    patterns: [/@supabase\/(supabase-js|ssr|auth-helpers)/, /createClient\s*\(\s*process\.env\.[A-Z_]*SUPABASE/, /SUPABASE_URL/, /supabase\.co/],
    pathPatterns: [/(^|\/)supabase\/config\.toml$/i],
  },
  {
    serviceKey: 'postgres',
    name: 'PostgreSQL',
    category: 'database',
    patterns: [/\bfrom\s+['"]pg['"]/, /require\(['"]pg['"]\)/, /postgres(ql)?:\/\//, /\bpsycopg2\b/],
  },
  {
    serviceKey: 'prisma',
    name: 'Prisma',
    category: 'database',
    patterns: [/@prisma\/client/, /\bPrismaClient\b/],
  },
  {
    serviceKey: 'mongodb',
    name: 'MongoDB',
    category: 'database',
    patterns: [/\bmongoose\b/, /\bmongodb(\+srv)?:\/\//, /from\s+['"]mongodb['"]/],
  },
  {
    serviceKey: 'redis',
    name: 'Redis',
    category: 'database',
    patterns: [/\bioredis\b/, /from\s+['"]redis['"]/, /@upstash\/redis/],
  },
  {
    serviceKey: 'openai',
    name: 'OpenAI',
    category: 'ai',
    patterns: [/\bfrom\s+['"]openai['"]/, /new\s+OpenAI\s*\(/, /OPENAI_API_KEY/, /api\.openai\.com/],
  },
  {
    serviceKey: 'groq',
    name: 'Groq',
    category: 'ai',
    patterns: [/groq-sdk/, /GROQ_API_KEY/, /api\.groq\.com/],
  },
  {
    serviceKey: 'anthropic',
    name: 'Anthropic',
    category: 'ai',
    patterns: [/@anthropic-ai\/sdk/, /ANTHROPIC_API_KEY/, /api\.anthropic\.com/],
  },
  {
    serviceKey: 'huggingface',
    name: 'Hugging Face',
    category: 'ai',
    patterns: [/@huggingface\//, /HUGGINGFACE(HUB)?_(API_)?TOKEN/],
  },
  {
    serviceKey: 'stripe',
    name: 'Stripe',
    category: 'payments',
    patterns: [/\bfrom\s+['"]stripe['"]/, /new\s+Stripe\s*\(/, /STRIPE_(SECRET|PUBLISHABLE|WEBHOOK)/, /api\.stripe\.com/],
  },
  {
    serviceKey: 'paypal',
    name: 'PayPal',
    category: 'payments',
    patterns: [/@paypal\//, /PAYPAL_(CLIENT_ID|SECRET)/],
  },
  {
    serviceKey: 'moyasar',
    name: 'Moyasar',
    category: 'payments',
    patterns: [/moyasar/i, /MOYASAR_(API_)?KEY/],
  },
  {
    serviceKey: 'tap',
    name: 'Tap Payments',
    category: 'payments',
    patterns: [/TAP_SECRET_KEY/, /api\.tap\.company/],
  },
  {
    serviceKey: 'resend',
    name: 'Resend',
    category: 'email',
    patterns: [/\bfrom\s+['"]resend['"]/, /new\s+Resend\s*\(/, /RESEND_API_KEY/],
  },
  {
    serviceKey: 'sendgrid',
    name: 'SendGrid',
    category: 'email',
    patterns: [/@sendgrid\//, /SENDGRID_API_KEY/],
  },
  {
    serviceKey: 'nodemailer',
    name: 'Nodemailer (SMTP)',
    category: 'email',
    patterns: [/\bnodemailer\b/, /SMTP_(HOST|USER|PASS)/],
  },
  {
    serviceKey: 'twilio',
    name: 'Twilio',
    category: 'email',
    patterns: [/\btwilio\b/, /TWILIO_(ACCOUNT_SID|AUTH_TOKEN)/],
  },
  {
    serviceKey: 'vercel',
    name: 'Vercel',
    category: 'hosting',
    patterns: [/@vercel\//, /VERCEL_(URL|ENV|PROJECT_ID)/],
    pathPatterns: [/(^|\/)vercel\.json$/i],
  },
  {
    serviceKey: 'netlify',
    name: 'Netlify',
    category: 'hosting',
    patterns: [/@netlify\//, /NETLIFY_/],
    pathPatterns: [/(^|\/)netlify\.toml$/i],
  },
  {
    serviceKey: 'aws',
    name: 'AWS',
    category: 'hosting',
    patterns: [/@aws-sdk\//, /\bboto3\b/, /AWS_(ACCESS_KEY_ID|REGION|SECRET_ACCESS_KEY)/],
  },
  {
    serviceKey: 'cloudflare',
    name: 'Cloudflare',
    category: 'hosting',
    patterns: [/@cloudflare\//, /\bwrangler\b/, /CLOUDFLARE_(API_TOKEN|ACCOUNT_ID)/],
  },
  {
    serviceKey: 'railway',
    name: 'Railway',
    category: 'hosting',
    patterns: [/RAILWAY_/],
    pathPatterns: [/(^|\/)railway\.json$/i],
  },
  {
    serviceKey: 'clerk',
    name: 'Clerk',
    category: 'auth',
    patterns: [/@clerk\//, /CLERK_(SECRET_KEY|PUBLISHABLE_KEY)/],
  },
  {
    serviceKey: 'nextauth',
    name: 'Auth.js / NextAuth',
    category: 'auth',
    patterns: [/next-auth/, /@auth\/core/, /NEXTAUTH_(URL|SECRET)/],
  },
  {
    serviceKey: 'firebase',
    name: 'Firebase',
    category: 'auth',
    patterns: [/\bfirebase\b/, /FIREBASE_(API_KEY|PROJECT_ID)/],
  },
  {
    serviceKey: 'posthog',
    name: 'PostHog',
    category: 'analytics',
    patterns: [/posthog-(js|node)/, /POSTHOG_(API_)?KEY/],
  },
  {
    serviceKey: 'sentry',
    name: 'Sentry',
    category: 'analytics',
    patterns: [/@sentry\//, /SENTRY_(DSN|AUTH_TOKEN)/],
  },
  {
    serviceKey: 'ga',
    name: 'Google Analytics',
    category: 'analytics',
    patterns: [/googletagmanager\.com/, /gtag\s*\(/, /NEXT_PUBLIC_GA_/],
  },
]

/** Redact anything that looks like a live credential before storing a snippet. */
export function redactSnippet(line: string): string {
  return line
    .trim()
    .slice(0, 200)
    .replace(/(['"])(?:sk|pk|rk)[-_][A-Za-z0-9_-]{8,}\1/g, '$1[redacted]$1')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/(=\s*|:\s*)(['"])[A-Za-z0-9_\-]{32,}\2/g, '$1$2[redacted]$2')
}

/**
 * Find every external service, with the file and line that proves it.
 *
 * Package manifests are searched first so the evidence points at the
 * dependency declaration when there is one — a more useful citation than
 * an arbitrary import site.
 */
export function extractServices(files: ScanFile[]): DetectedService[] {
  const found = new Map<string, DetectedService>()

  const ordered = [...files].sort((a, b) => {
    const rank = (f: ScanFile) => {
      const name = fileName(f.path).toLowerCase()
      if (name === 'package.json' || name === 'requirements.txt') return 0
      if (name === 'pyproject.toml' || name === 'go.mod' || name === 'cargo.toml') return 1
      return 2
    }
    return rank(a) - rank(b)
  })

  for (const file of ordered) {
    // Variable names alone are weak evidence; they are covered by the
    // env extractor. Skip templates here to avoid citing them as usage.
    if (file.isEnvTemplate) continue

    const lines = file.text.split(/\r?\n/)

    for (const signature of SIGNATURES) {
      if (found.has(signature.serviceKey)) continue

      // Presence-based: the file existing is itself the evidence.
      if (signature.pathPatterns?.some((pattern) => pattern.test(file.path))) {
        found.set(signature.serviceKey, {
          serviceKey: signature.serviceKey,
          name: signature.name,
          category: signature.category,
          evidencePath: file.path,
          evidenceLine: 1,
          evidenceSnippet: redactSnippet(lines[0] ?? file.path),
          source: 'parsed',
        })
        continue
      }

      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? ''
        if (!signature.patterns.some((pattern) => pattern.test(line))) continue

        found.set(signature.serviceKey, {
          serviceKey: signature.serviceKey,
          name: signature.name,
          category: signature.category,
          evidencePath: file.path,
          evidenceLine: i + 1,
          evidenceSnippet: redactSnippet(line),
          source: 'parsed',
        })
        break
      }
    }
  }

  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}
