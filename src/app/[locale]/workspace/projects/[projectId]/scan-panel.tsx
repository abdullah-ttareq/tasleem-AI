'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { AlertTriangle, FileArchive, ShieldCheck, Upload } from 'lucide-react'
import { Button, Card, Spinner } from '@/components/ui'
import { LIMITS, ScanError, scanArchive, type ScanProgress } from '@/features/scanning'
import { saveScanResults } from './actions'

type Phase = 'idle' | 'scanning' | 'saving' | 'error'

/**
 * The upload and scan panel.
 *
 * The archive is read by a Web Worker in this browser. Only the
 * extracted facts are posted to the server. ADR-0002.
 */
export function ScanPanel({ projectId }: { projectId: string }) {
  const t = useTranslations('project')
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState<ScanProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  async function handleFile(file: File) {
    setError(null)
    setPhase('scanning')
    setProgress(null)

    try {
      const facts = await scanArchive(file, setProgress)

      setPhase('saving')
      const result = await saveScanResults({
        projectId,
        archiveName: file.name.slice(0, 300),
        archiveBytes: file.size,
        contentHash: facts.contentHash,
        filesScanned: facts.counters.filesRead,
        filesSkipped: facts.counters.filesSkipped,
        languages: facts.manifest.languages,
        stack: [...facts.manifest.frameworks, ...facts.manifest.languages].slice(0, 40),
        services: facts.services.map((service) => ({
          serviceKey: service.serviceKey,
          name: service.name,
          category: service.category,
          evidencePath: service.evidencePath,
          evidenceLine: service.evidenceLine,
          evidenceSnippet: service.evidenceSnippet,
        })),
        envVars: facts.envVars.map((variable) => ({
          name: variable.name,
          isSensitive: variable.isSensitive,
          isPublic: variable.isPublic,
          foundInPath: variable.foundInPath,
          foundInLine: variable.foundInLine,
        })),
        routes: facts.routes,
        deployment: {
          hasDockerfile: facts.deployment.hasDockerfile,
          hasVercelConfig: facts.deployment.hasVercelConfig,
          hasCi: facts.deployment.hasCi,
          hasMigrations: facts.deployment.hasMigrations,
          hasBackupSignal: facts.deployment.hasBackupSignal,
          platforms: facts.deployment.platforms,
          runCommands: facts.deployment.runCommands,
        },
        documentation: {
          readmeWords: facts.documentation.readmeWords,
          sectionsFound: facts.documentation.sectionsFound,
          docFileCount: facts.documentation.docFiles.length,
          hasLicense: facts.documentation.hasLicense,
        },
        chunks: facts.chunks,
      })

      if (result.error) {
        setError(t(`scanErrors.unknown`))
        setPhase('error')
        return
      }

      setPhase('idle')
      startTransition(() => router.refresh())
    } catch (caught) {
      const code = caught instanceof ScanError ? caught.failure.code : 'unknown'
      setError(t(`scanErrors.${code}` as 'scanErrors.unknown'))
      setPhase('error')
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const busy = phase === 'scanning' || phase === 'saving'

  return (
    <Card className="p-6">
      <h2 className="flex items-center gap-2.5 text-[15px] font-semibold text-tas-ink">
        <FileArchive size={17} aria-hidden />
        {t('uploadTitle')}
      </h2>
      <p className="mt-2 text-sm leading-[1.8] text-tas-text-2">{t('uploadBody')}</p>

      <p className="mt-3 flex items-start gap-2 text-[13px] leading-[1.7] text-tas-ok">
        <ShieldCheck size={15} aria-hidden className="mt-0.5 shrink-0" />
        <span>{t('envVarsNote')}</span>
      </p>

      <div className="mt-5">
        <input
          ref={inputRef}
          id="archive"
          type="file"
          accept=".zip,application/zip,application/x-zip-compressed"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void handleFile(file)
          }}
        />
        <Button
          type="button"
          size="lg"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          <Upload size={17} aria-hidden />
          <span>{t('chooseFile')}</span>
        </Button>
        <p className="mt-2 font-mono text-xs text-tas-muted" dir="ltr">
          ZIP · max {Math.round(LIMITS.maxArchiveBytes / 1024 / 1024)} MB
        </p>
      </div>

      {busy && (
        <div className="mt-5 rounded-tas-lg border border-tas-border-soft bg-tas-bg p-4">
          <Spinner label={phase === 'saving' ? t('analysisRunning') : t('scanning')} />
          {progress && (
            <p className="mt-2.5 font-mono text-xs text-tas-muted" dir="ltr">
              {progress.filesRead} {t('filesRead')} · {progress.entriesSeen} entries
              {progress.currentPath ? ` · ${progress.currentPath.slice(-48)}` : ''}
            </p>
          )}
        </div>
      )}

      {phase === 'error' && error && (
        <p
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-tas-lg border border-tas-bad bg-tas-bad/5 p-3.5 text-[13.5px] leading-[1.7] text-tas-bad"
        >
          <AlertTriangle size={15} aria-hidden className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </Card>
  )
}
