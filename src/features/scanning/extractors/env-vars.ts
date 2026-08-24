import { extractEnvNames } from '../guards'
import type { EnvVarFact, ScanFile } from '../types'

/**
 * Names that are public by convention. Everything else is assumed
 * sensitive — the safe default when we cannot know.
 */
const PUBLIC_PREFIXES = ['NEXT_PUBLIC_', 'VITE_', 'PUBLIC_', 'REACT_APP_', 'EXPO_PUBLIC_']

/** Names that are configuration, not credentials. */
const NON_SENSITIVE_PATTERNS = [
  /_(URL|URI|HOST|PORT|REGION|ENV|MODE|MODEL|VERSION|LOCALE|TIMEOUT|LIMIT)$/,
  /^(NODE_ENV|PORT|HOST|TZ|LOG_LEVEL|DEBUG)$/,
]

const SENSITIVE_PATTERNS = [
  /(KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIAL|PRIVATE|SALT|PEPPER|SIGNATURE|DSN)/,
]

export function isPublicName(name: string): boolean {
  return PUBLIC_PREFIXES.some((prefix) => name.startsWith(prefix))
}

export function isSensitiveName(name: string): boolean {
  if (isPublicName(name)) return false
  if (SENSITIVE_PATTERNS.some((pattern) => pattern.test(name))) return true
  if (NON_SENSITIVE_PATTERNS.some((pattern) => pattern.test(name))) return false
  return true
}

/**
 * Collect environment variable NAMES from two sources: `.env.example`
 * templates and `process.env.X` / `os.environ[...]` references in code.
 *
 * No value is ever read. For templates, the right-hand side is discarded
 * inside extractEnvNames before it reaches this function. ADR-0001.
 */
export function extractEnvVars(files: ScanFile[]): EnvVarFact[] {
  const found = new Map<string, EnvVarFact>()

  const record = (name: string, path: string, line: number) => {
    if (found.has(name)) return
    found.set(name, {
      name,
      isSensitive: isSensitiveName(name),
      isPublic: isPublicName(name),
      foundInPath: path,
      foundInLine: line,
    })
  }

  // Templates first: they are the authoritative list of what the project
  // expects, and they name variables that code may access dynamically.
  for (const file of files) {
    if (!file.isEnvTemplate) continue
    for (const { name, line } of extractEnvNames(file.text)) {
      record(name, file.path, line)
    }
  }

  const usagePatterns = [
    /process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
    /process\.env\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g,
    /import\.meta\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
    /os\.environ(?:\.get)?[[(]\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g,
    /getenv\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g,
    /Deno\.env\.get\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g,
  ]

  for (const file of files) {
    if (file.isEnvTemplate) continue
    const lines = file.text.split(/\r?\n/)

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? ''
      for (const pattern of usagePatterns) {
        pattern.lastIndex = 0
        let match = pattern.exec(line)
        while (match !== null) {
          const name = match[1]
          if (name && name.length <= 128) record(name, file.path, i + 1)
          match = pattern.exec(line)
        }
      }
    }
  }

  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}
