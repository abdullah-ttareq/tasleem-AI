import { fileName, normalizePath } from '../guards'
import type { ApiRouteFact, ScanFile } from '../types'

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

/** Turn `src/app/api/orders/[id]/route.ts` into `/api/orders/[id]`. */
function appRouterPath(filePath: string): string | null {
  const normalized = normalizePath(filePath)
  const marker = normalized.match(/(?:^|\/)(?:src\/)?app\/(.+)\/route\.[cm]?[jt]sx?$/)
  if (!marker?.[1]) return null

  const segments = marker[1]
    .split('/')
    // Route groups like (shop) do not appear in the URL.
    .filter((segment) => !(segment.startsWith('(') && segment.endsWith(')')))

  return `/${segments.join('/')}`
}

/** Turn `pages/api/orders.ts` into `/api/orders`. */
function pagesRouterPath(filePath: string): string | null {
  const normalized = normalizePath(filePath)
  const marker = normalized.match(/(?:^|\/)(?:src\/)?pages\/(api\/.+)\.[cm]?[jt]sx?$/)
  if (!marker?.[1]) return null
  return `/${marker[1].replace(/\/index$/, '')}`
}

function guessAuthMode(text: string): string | null {
  if (/webhook/i.test(text) && /(signature|constructEvent|verify)/i.test(text)) {
    return 'signed'
  }
  if (/(getUser|getSession|auth\(\)|requireUser|currentUser|verifyToken|jwt)/i.test(text)) {
    return 'auth'
  }
  if (/(rateLimit|ratelimit|throttle)/i.test(text)) return 'rate_limited'
  return null
}

/**
 * Discover HTTP endpoints.
 *
 * Covers the Next.js App Router, the Pages Router, and Express-style
 * `app.get('/path', ...)` registrations. Anything found carries the file
 * it came from, so the technician portal can link straight to it.
 */
export function extractRoutes(files: ScanFile[]): ApiRouteFact[] {
  const routes = new Map<string, ApiRouteFact>()

  const add = (method: string, path: string, filePath: string, authMode: string | null) => {
    const key = `${method} ${path}`
    if (!routes.has(key)) routes.set(key, { method, path, authMode, filePath })
  }

  for (const file of files) {
    const name = fileName(file.path).toLowerCase()

    // App Router: exported functions named after HTTP verbs.
    if (/^route\.[cm]?[jt]sx?$/.test(name)) {
      const path = appRouterPath(file.path)
      if (path) {
        const authMode = guessAuthMode(file.text)
        const exported = HTTP_METHODS.filter((method) =>
          new RegExp(
            `export\\s+(?:async\\s+)?function\\s+${method}\\b|export\\s+const\\s+${method}\\s*=`,
          ).test(file.text),
        )
        for (const method of exported.length > 0 ? exported : ['GET']) {
          add(method, path, file.path, authMode)
        }
      }
      continue
    }

    const pagesPath = pagesRouterPath(file.path)
    if (pagesPath) {
      add('ANY', pagesPath, file.path, guessAuthMode(file.text))
      continue
    }

    // Express / Fastify / Hono style registrations.
    for (const match of file.text.matchAll(
      /\b(?:app|router|server)\s*\.\s*(get|post|put|patch|delete|options|head)\s*\(\s*['"`]([^'"`]+)['"`]/gi,
    )) {
      const method = match[1]?.toUpperCase()
      const path = match[2]
      if (method && path?.startsWith('/')) {
        add(method, path, file.path, guessAuthMode(file.text))
      }
    }

    // Python decorators: @app.get("/path") and @router.post("/path").
    for (const match of file.text.matchAll(
      /@(?:app|router)\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/gi,
    )) {
      const method = match[1]?.toUpperCase()
      const path = match[2]
      if (method && path?.startsWith('/')) add(method, path, file.path, null)
    }
  }

  return [...routes.values()].sort((a, b) => a.path.localeCompare(b.path))
}
