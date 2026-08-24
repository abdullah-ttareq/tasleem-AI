import { LIMITS } from './limits'
import type { ScanFacts, ScanFailure, ScanProgress, WorkerResponse } from './types'

export { LIMITS } from './limits'
export * from './types'
export { extractFacts, buildChunks, fingerprint } from './pipeline'

export class ScanError extends Error {
  readonly failure: ScanFailure

  constructor(failure: ScanFailure) {
    super(failure.code)
    this.name = 'ScanError'
    this.failure = failure
  }
}

/**
 * Scan a ZIP archive.
 *
 * The interface says nothing about where the work happens — today a
 * browser worker, tomorrow possibly a server job. That is the seam;
 * callers never learn which side of it they are on. ADR-0002.
 */
export function scanArchive(
  file: File,
  onProgress?: (progress: ScanProgress) => void,
): Promise<ScanFacts> {
  if (file.size > LIMITS.maxArchiveBytes) {
    return Promise.reject(new ScanError({ code: 'archive_too_large' }))
  }

  return new Promise<ScanFacts>((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
    })

    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      worker.terminate()
      fn()
    }

    worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const message = event.data
      if (message.type === 'progress') {
        onProgress?.(message.progress)
        return
      }
      if (message.type === 'done') {
        finish(() => resolve(message.facts))
        return
      }
      finish(() => reject(new ScanError(message.failure)))
    })

    worker.addEventListener('error', (event) => {
      finish(() =>
        reject(new ScanError({ code: 'unknown', detail: event.message || 'worker error' })),
      )
    })

    file
      .arrayBuffer()
      .then((buffer) => {
        // Transferred, not copied: a 50 MB archive is not duplicated.
        worker.postMessage({ type: 'scan', buffer, archiveName: file.name }, [buffer])
      })
      .catch((error: unknown) => {
        finish(() =>
          reject(
            new ScanError({
              code: 'unknown',
              detail: error instanceof Error ? error.message : 'could not read file',
            }),
          ),
        )
      })
  })
}
