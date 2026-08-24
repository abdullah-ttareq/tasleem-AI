import { extractDeployment } from './extractors/deployment'
import { extractDocumentation } from './extractors/documentation'
import { extractEnvVars } from './extractors/env-vars'
import { extractManifest } from './extractors/manifest'
import { extractRoutes } from './extractors/routes'
import { extractServices, redactSnippet } from './extractors/services'
import { fileName } from './guards'
import type { IndexChunk, ScanCounters, ScanFacts, ScanFile } from './types'

/** Lines per index chunk. Small enough to cite precisely, large enough to mean something. */
const CHUNK_LINES = 40
const CHUNK_OVERLAP = 5
const MAX_CHUNKS = 400
const MAX_CHUNK_CHARS = 4000

/**
 * A stable, order-independent fingerprint of the extracted facts.
 *
 * Re-uploading the same archive produces the same hash, so the stored AI
 * analysis is reused instead of being paid for twice. FNV-1a is enough:
 * this is a cache key, not a security boundary.
 */
export function fingerprint(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }

  let second = 0x01000193
  for (let i = input.length - 1; i >= 0; i -= 1) {
    second ^= input.charCodeAt(i)
    second = Math.imul(second, 0x811c9dc5) >>> 0
  }

  return (
    hash.toString(16).padStart(8, '0') +
    second.toString(16).padStart(8, '0') +
    input.length.toString(16)
  )
}

/**
 * Split readable files into overlapping line windows for retrieval.
 *
 * Env templates are excluded: their only useful content is variable
 * names, which are already recorded as facts, and indexing them would
 * put a secrets-shaped document into the search corpus.
 */
export function buildChunks(files: ScanFile[]): IndexChunk[] {
  const chunks: IndexChunk[] = []

  const ranked = [...files].sort((a, b) => {
    const rank = (f: ScanFile) => {
      const name = fileName(f.path).toLowerCase()
      if (name.startsWith('readme')) return 0
      if (name === 'package.json' || name === 'requirements.txt') return 1
      if (name.startsWith('dockerfile') || name === 'vercel.json') return 2
      if (/\.(md|mdx|rst)$/.test(name)) return 3
      return 4
    }
    return rank(a) - rank(b)
  })

  for (const file of ranked) {
    if (file.isEnvTemplate) continue
    if (chunks.length >= MAX_CHUNKS) break

    const lines = file.text.split(/\r?\n/)
    if (lines.length === 0) continue

    for (let start = 0; start < lines.length; start += CHUNK_LINES - CHUNK_OVERLAP) {
      if (chunks.length >= MAX_CHUNKS) break

      const end = Math.min(start + CHUNK_LINES, lines.length)
      const body = lines.slice(start, end).join('\n').trim()
      if (body.length < 30) continue

      chunks.push({
        path: file.path,
        lineStart: start + 1,
        lineEnd: end,
        // Redact defensively: a hard-coded key in source must not become
        // a searchable, quotable chunk.
        content: body.slice(0, MAX_CHUNK_CHARS).split('\n').map(redactSnippet).join('\n'),
      })

      if (end >= lines.length) break
    }
  }

  return chunks
}

/**
 * Run every extractor over the surviving files and assemble the facts.
 *
 * Pure: no DOM, no network, no clock. The worker calls it, and so do the
 * tests, over the same interface.
 */
export function extractFacts(files: ScanFile[], counters: ScanCounters): ScanFacts {
  const manifest = extractManifest(files)
  const services = extractServices(files)
  const envVars = extractEnvVars(files)
  const routes = extractRoutes(files)
  const deployment = extractDeployment(files)
  const documentation = extractDocumentation(files)
  const chunks = buildChunks(files)

  const contentHash = fingerprint(
    JSON.stringify({
      services: services.map((s) => [s.serviceKey, s.evidencePath, s.evidenceLine]),
      envVars: envVars.map((e) => e.name),
      routes: routes.map((r) => `${r.method} ${r.path}`),
      frameworks: manifest.frameworks,
      dependencies: manifest.dependencies,
      deployment: [
        deployment.hasDockerfile,
        deployment.hasVercelConfig,
        deployment.hasBackupSignal,
        deployment.hasCi,
        deployment.hasMigrations,
      ],
      documentation: documentation.sectionsFound,
    }),
  )

  return {
    manifest,
    services,
    envVars,
    routes,
    deployment,
    documentation,
    counters,
    contentHash,
    chunks,
  }
}
