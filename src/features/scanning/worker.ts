/// <reference lib="webworker" />

/**
 * The scanning worker.
 *
 * Everything here runs off the main thread, in memory, in the user's
 * browser. No file is executed, nothing is written to disk, and the
 * archive never leaves the machine. ADR-0002.
 */

import { unzip, type Unzipped } from 'fflate'
import { decideEntry, normalizePath } from './guards'
import { LIMITS } from './limits'
import { extractFacts } from './pipeline'
import type {
  ScanCounters,
  ScanFile,
  ScanFailure,
  WorkerRequest,
  WorkerResponse,
} from './types'

const ctx = self as unknown as DedicatedWorkerGlobalScope

function post(message: WorkerResponse) {
  ctx.postMessage(message)
}

function fail(failure: ScanFailure): void {
  post({ type: 'error', failure })
}

function inflate(buffer: Uint8Array): Promise<Unzipped> {
  return new Promise((resolve, reject) => {
    unzip(buffer, (error, result) => {
      if (error) reject(error)
      else resolve(result)
    })
  })
}

async function run(request: WorkerRequest): Promise<void> {
  const compressed = new Uint8Array(request.buffer)

  if (compressed.byteLength > LIMITS.maxArchiveBytes) {
    return fail({ code: 'archive_too_large' })
  }

  // ZIP local file header. Checked before handing bytes to the inflater.
  const isZip =
    compressed[0] === 0x50 &&
    compressed[1] === 0x4b &&
    (compressed[2] === 0x03 || compressed[2] === 0x05 || compressed[2] === 0x07)
  if (!isZip) return fail({ code: 'not_a_zip' })

  let entries: Unzipped
  try {
    entries = await inflate(compressed)
  } catch (error) {
    return fail({
      code: 'not_a_zip',
      detail: error instanceof Error ? error.message : undefined,
    })
  }

  const paths = Object.keys(entries)
  if (paths.length === 0) return fail({ code: 'empty_archive' })
  if (paths.length > LIMITS.maxEntries) return fail({ code: 'too_many_entries' })

  const counters: ScanCounters = {
    entriesSeen: 0,
    filesRead: 0,
    filesSkipped: 0,
    bytesInflated: 0,
    skippedByReason: {},
  }

  const skip = (reason: string) => {
    counters.filesSkipped += 1
    counters.skippedByReason[reason] = (counters.skippedByReason[reason] ?? 0) + 1
  }

  const decoder = new TextDecoder('utf-8', { fatal: false })
  const files: ScanFile[] = []

  for (const rawPath of paths) {
    counters.entriesSeen += 1

    const bytes = entries[rawPath]
    if (!bytes) continue

    // Directory entries carry no content.
    if (rawPath.endsWith('/') || bytes.byteLength === 0) continue

    counters.bytesInflated += bytes.byteLength

    // Bomb detection, checked continuously rather than at the end so we
    // stop inflating as soon as the shape looks hostile.
    if (counters.bytesInflated > LIMITS.maxInflatedBytes) {
      return fail({ code: 'inflated_too_large' })
    }
    if (
      counters.bytesInflated / Math.max(compressed.byteLength, 1) >
        LIMITS.maxInflationRatio &&
      counters.bytesInflated > 10 * 1024 * 1024
    ) {
      return fail({ code: 'zip_bomb' })
    }

    const decision = decideEntry(rawPath, bytes.byteLength)
    if (!decision.include) {
      skip(decision.reason)
      continue
    }

    let text: string
    try {
      text = decoder.decode(bytes)
    } catch {
      skip('not_text')
      continue
    }

    // A high proportion of replacement characters means this was binary
    // wearing a text extension.
    const sample = text.slice(0, 2000)
    const replacements = (sample.match(/�/g) ?? []).length
    if (sample.length > 0 && replacements / sample.length > 0.05) {
      skip('not_text')
      continue
    }

    files.push({
      path: normalizePath(rawPath),
      text,
      bytes: bytes.byteLength,
      isEnvTemplate: decision.isEnvTemplate,
    })
    counters.filesRead += 1

    if (counters.filesRead % 25 === 0) {
      post({
        type: 'progress',
        progress: {
          phase: 'reading',
          filesRead: counters.filesRead,
          entriesSeen: counters.entriesSeen,
          currentPath: normalizePath(rawPath),
        },
      })
    }
  }

  if (files.length === 0) {
    return fail({ code: 'empty_archive', detail: 'no readable source files' })
  }

  post({
    type: 'progress',
    progress: {
      phase: 'extracting',
      filesRead: counters.filesRead,
      entriesSeen: counters.entriesSeen,
      currentPath: '',
    },
  })

  const facts = extractFacts(files, counters)

  post({
    type: 'progress',
    progress: {
      phase: 'done',
      filesRead: counters.filesRead,
      entriesSeen: counters.entriesSeen,
      currentPath: '',
    },
  })

  post({ type: 'done', facts })

  // Drop references so the archive is collectable immediately.
  files.length = 0
}

ctx.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  if (event.data?.type !== 'scan') return
  void run(event.data).catch((error: unknown) => {
    fail({
      code: 'unknown',
      detail: error instanceof Error ? error.message : 'scan failed',
    })
  })
})
