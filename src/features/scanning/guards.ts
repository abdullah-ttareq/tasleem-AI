/**
 * Safety rules applied to every archive entry.
 *
 * All pure functions of a path string, so the whole policy is testable
 * without a browser, an archive, or a network.
 */

import {
  BLOCKED_EXTENSIONS,
  ENV_TEMPLATE_PATTERNS,
  LIMITS,
  NOTABLE_FILENAMES,
  ROOT_DEPTH,
  ROOT_ONLY_SKIPPED_DIRECTORIES,
  SECRET_FILE_PATTERNS,
  SKIPPED_DIRECTORIES,
  TEXT_EXTENSIONS,
} from './limits'

export type RejectionReason =
  | 'path_traversal'
  | 'absolute_path'
  | 'path_too_long'
  | 'skipped_directory'
  | 'secret_file'
  | 'blocked_extension'
  | 'not_text'
  | 'too_large'

export type EntryDecision =
  | { include: true; isEnvTemplate: boolean }
  | { include: false; reason: RejectionReason }

/** Normalise separators and strip the archive's single root folder. */
export function normalizePath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/')
}

/**
 * Zip Slip / path traversal check.
 *
 * Rejects `..` segments, absolute paths, Windows drive letters, UNC
 * paths and embedded null bytes. Runs before anything else.
 */
export function isPathSafe(path: string): boolean {
  if (!path || path.includes('\0')) return false
  if (path.length > LIMITS.maxPathLength) return false

  const normalized = normalizePath(path)
  if (normalized.startsWith('/')) return false
  if (/^[a-zA-Z]:/.test(normalized)) return false
  if (normalized.startsWith('//')) return false

  return !normalized.split('/').includes('..')
}

/**
 * True when the file sits inside a directory we skip.
 *
 * Two rules, because they are not the same problem: `node_modules` is
 * never source at any depth, while `build` is output only near the
 * root — `src/lib/build/` is ordinary code and must be read.
 */
export function isInSkippedDirectory(path: string): boolean {
  const segments = normalizePath(path).split('/').slice(0, -1)

  return segments.some((segment, index) => {
    if (SKIPPED_DIRECTORIES.has(segment)) return true
    return index <= ROOT_DEPTH && ROOT_ONLY_SKIPPED_DIRECTORIES.has(segment)
  })
}

/**
 * True when the file may hold secret values.
 *
 * These are never opened. Note this deliberately returns false for
 * `.env.example` and friends — see isEnvTemplate.
 */
export function isSecretFile(path: string): boolean {
  const normalized = normalizePath(path)
  return SECRET_FILE_PATTERNS.some((pattern) => pattern.test(normalized))
}

/** True for `.env.example` and friends: names are readable, values are not. */
export function isEnvTemplate(path: string): boolean {
  const normalized = normalizePath(path)
  return ENV_TEMPLATE_PATTERNS.some((pattern) => pattern.test(normalized))
}

export function fileName(path: string): string {
  const normalized = normalizePath(path)
  return normalized.slice(normalized.lastIndexOf('/') + 1)
}

export function extensionOf(path: string): string {
  const name = fileName(path)
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export function isBlockedExtension(path: string): boolean {
  return BLOCKED_EXTENSIONS.has(extensionOf(path))
}

/** Would we get analytical value from this file's text? */
export function isTextCandidate(path: string): boolean {
  const name = fileName(path).toLowerCase()
  if (NOTABLE_FILENAMES.has(name)) return true
  if (name.startsWith('dockerfile')) return true
  if (name.startsWith('readme')) return true

  const ext = extensionOf(path)
  if (!ext) return false
  return TEXT_EXTENSIONS.has(ext)
}

/**
 * The single decision point for an archive entry.
 *
 * Order matters: traversal first (a hostile path is rejected before any
 * other rule can be tricked by it), then secrets, then the cheap filters.
 */
export function decideEntry(path: string, sizeBytes: number): EntryDecision {
  if (!path || path.includes('\0')) return { include: false, reason: 'path_traversal' }
  if (path.length > LIMITS.maxPathLength) return { include: false, reason: 'path_too_long' }

  const normalized = normalizePath(path)

  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return { include: false, reason: 'absolute_path' }
  }
  if (!isPathSafe(path)) return { include: false, reason: 'path_traversal' }
  if (isInSkippedDirectory(normalized)) {
    return { include: false, reason: 'skipped_directory' }
  }

  const envTemplate = isEnvTemplate(normalized)

  // Secret files are refused even though .env.example passes: the
  // template check runs first and is narrower than the secret patterns.
  if (!envTemplate && isSecretFile(normalized)) {
    return { include: false, reason: 'secret_file' }
  }

  if (isBlockedExtension(normalized)) {
    return { include: false, reason: 'blocked_extension' }
  }
  if (sizeBytes > LIMITS.maxFileBytes) return { include: false, reason: 'too_large' }
  if (!envTemplate && !isTextCandidate(normalized)) {
    return { include: false, reason: 'not_text' }
  }

  return { include: true, isEnvTemplate: envTemplate }
}

/**
 * Strip values from a `.env.example`, keeping only the variable names.
 *
 * The right-hand side of `=` is discarded here, at the earliest possible
 * point, so a real value pasted into a template never reaches memory
 * that outlives this call. ADR-0001.
 */
export function extractEnvNames(text: string): { name: string; line: number }[] {
  const out: { name: string; line: number }[] = []
  const lines = text.split(/\r?\n/)

  for (let i = 0; i < lines.length; i += 1) {
    const line = (lines[i] ?? '').trim()
    if (!line || line.startsWith('#')) continue

    const eq = line.indexOf('=')
    if (eq <= 0) continue

    const name = line.slice(0, eq).replace(/^export\s+/, '').trim()
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && name.length <= 128) {
      out.push({ name, line: i + 1 })
    }
  }

  return out
}
