/** Shared shapes for scanning. Kept free of DOM types so extractors run in Node tests. */

export type FactSource = 'parsed' | 'inferred'

export type ServiceCategory =
  | 'database'
  | 'payments'
  | 'email'
  | 'ai'
  | 'hosting'
  | 'auth'
  | 'analytics'
  | 'other'

/** A file that survived every guard, held in memory only. */
export type ScanFile = {
  path: string
  text: string
  bytes: number
  isEnvTemplate: boolean
}

export type DetectedService = {
  serviceKey: string
  name: string
  category: ServiceCategory
  evidencePath: string
  evidenceLine: number
  evidenceSnippet: string
  source: FactSource
}

export type EnvVarFact = {
  name: string
  isSensitive: boolean
  isPublic: boolean
  foundInPath: string
  foundInLine: number
}

export type ApiRouteFact = {
  method: string
  path: string
  authMode: string | null
  filePath: string
}

export type ManifestFact = {
  packageManagers: string[]
  frameworks: string[]
  languages: string[]
  runtimeVersions: Record<string, string>
  scripts: Record<string, string>
  dependencyCount: number
  dependencies: string[]
}

export type DeploymentFact = {
  hasDockerfile: boolean
  hasCompose: boolean
  hasVercelConfig: boolean
  hasCi: boolean
  hasBackupSignal: boolean
  hasMigrations: boolean
  platforms: string[]
  runCommands: string[]
  notes: { path: string; line: number; text: string }[]
}

export type DocumentationFact = {
  readmePath: string | null
  readmeExcerpt: string | null
  readmeWords: number
  docFiles: string[]
  hasLicense: boolean
  hasContributing: boolean
  sectionsFound: string[]
}

/** Text kept for the knowledge index, with evidence coordinates. */
export type IndexChunk = {
  path: string
  lineStart: number
  lineEnd: number
  content: string
}

export type ScanCounters = {
  entriesSeen: number
  filesRead: number
  filesSkipped: number
  bytesInflated: number
  skippedByReason: Record<string, number>
}

export type ScanFacts = {
  manifest: ManifestFact
  services: DetectedService[]
  envVars: EnvVarFact[]
  routes: ApiRouteFact[]
  deployment: DeploymentFact
  documentation: DocumentationFact
  counters: ScanCounters
  /** Stable fingerprint of the facts. Identical input reuses stored AI output. */
  contentHash: string
  chunks: IndexChunk[]
}

export type ScanProgress = {
  phase: 'reading' | 'extracting' | 'indexing' | 'done'
  filesRead: number
  entriesSeen: number
  currentPath: string
}

export type ScanFailure = {
  code:
    | 'archive_too_large'
    | 'too_many_entries'
    | 'inflated_too_large'
    | 'zip_bomb'
    | 'not_a_zip'
    | 'empty_archive'
    | 'unknown'
  detail?: string
}

export type WorkerRequest = { type: 'scan'; buffer: ArrayBuffer; archiveName: string }

export type WorkerResponse =
  | { type: 'progress'; progress: ScanProgress }
  | { type: 'done'; facts: ScanFacts }
  | { type: 'error'; failure: ScanFailure }
