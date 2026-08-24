import { fileName, normalizePath } from '../guards'
import type { DeploymentFact, ScanFile } from '../types'

const BACKUP_SIGNALS = [
  /\bpg_dump\b/i,
  /\bmysqldump\b/i,
  /\bbackup\b.*\b(schedule|cron|daily|weekly)\b/i,
  /\b(schedule|cron|daily|weekly)\b.*\bbackup\b/i,
  /\brestore\b.*\b(test|rehearsal|drill|verify)\b/i,
  /\bsnapshot\b.*\b(schedule|retention)\b/i,
]

/**
 * How the project runs and ships — and, just as importantly, whether it
 * says anything about backups.
 *
 * A missing backup signal is a finding, not an absence: it feeds the
 * `backup_restore` readiness segment, which is 20% of the score.
 */
export function extractDeployment(files: ScanFile[]): DeploymentFact {
  const platforms = new Set<string>()
  const runCommands: string[] = []
  const notes: { path: string; line: number; text: string }[] = []

  let hasDockerfile = false
  let hasCompose = false
  let hasVercelConfig = false
  let hasCi = false
  let hasBackupSignal = false
  let hasMigrations = false

  for (const file of files) {
    const name = fileName(file.path).toLowerCase()
    const path = normalizePath(file.path).toLowerCase()

    if (name.startsWith('dockerfile')) {
      hasDockerfile = true
      platforms.add('Docker')
    }
    if (name === 'docker-compose.yml' || name === 'docker-compose.yaml') {
      hasCompose = true
      platforms.add('Docker Compose')
    }
    if (name === 'vercel.json') {
      hasVercelConfig = true
      platforms.add('Vercel')
    }
    if (name === 'netlify.toml') platforms.add('Netlify')
    if (name === 'fly.toml') platforms.add('Fly.io')
    if (name === 'railway.json') platforms.add('Railway')
    if (name === 'procfile') platforms.add('Heroku')

    if (path.includes('.github/workflows/')) {
      hasCi = true
      platforms.add('GitHub Actions')
    }

    if (/(^|\/)(migrations|supabase\/migrations|prisma\/migrations)\//.test(path)) {
      hasMigrations = true
    }

    if (name === 'package.json') {
      try {
        const json: unknown = JSON.parse(file.text)
        const scripts =
          typeof json === 'object' && json !== null
            ? (json as { scripts?: Record<string, unknown> }).scripts
            : undefined
        for (const key of ['dev', 'build', 'start', 'test', 'migrate']) {
          const value = scripts?.[key]
          if (typeof value === 'string') runCommands.push(`npm run ${key}`)
        }
      } catch {
        // A malformed manifest is a finding for the reader, not a crash.
      }
    }

    // Backup signals appear in docs and scripts more often than in config.
    const lines = file.text.split(/\r?\n/)
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? ''
      if (BACKUP_SIGNALS.some((pattern) => pattern.test(line))) {
        hasBackupSignal = true
        if (notes.length < 10) {
          notes.push({ path: file.path, line: i + 1, text: line.trim().slice(0, 200) })
        }
      }
    }
  }

  return {
    hasDockerfile,
    hasCompose,
    hasVercelConfig,
    hasCi,
    hasBackupSignal,
    hasMigrations,
    platforms: [...platforms].sort(),
    runCommands: [...new Set(runCommands)],
    notes,
  }
}
