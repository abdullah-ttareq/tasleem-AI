import { extensionOf, fileName } from '../guards'
import type { ManifestFact, ScanFile } from '../types'

const FRAMEWORK_HINTS: { dep: RegExp; label: string }[] = [
  { dep: /^next$/, label: 'Next.js' },
  { dep: /^react$/, label: 'React' },
  { dep: /^vue$/, label: 'Vue' },
  { dep: /^nuxt$/, label: 'Nuxt' },
  { dep: /^@angular\/core$/, label: 'Angular' },
  { dep: /^svelte$/, label: 'Svelte' },
  { dep: /^express$/, label: 'Express' },
  { dep: /^fastify$/, label: 'Fastify' },
  { dep: /^nestjs$|^@nestjs\/core$/, label: 'NestJS' },
  { dep: /^tailwindcss$/, label: 'Tailwind CSS' },
  { dep: /^typescript$/, label: 'TypeScript' },
  { dep: /^django$/i, label: 'Django' },
  { dep: /^flask$/i, label: 'Flask' },
  { dep: /^fastapi$/i, label: 'FastAPI' },
  { dep: /^laravel\/framework$/, label: 'Laravel' },
]

const EXTENSION_LANGUAGES: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TypeScript',
  mts: 'TypeScript',
  cts: 'TypeScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  py: 'Python',
  rb: 'Ruby',
  go: 'Go',
  rs: 'Rust',
  java: 'Java',
  kt: 'Kotlin',
  php: 'PHP',
  cs: 'C#',
  swift: 'Swift',
  scala: 'Scala',
  sql: 'SQL',
  css: 'CSS',
  scss: 'CSS',
  html: 'HTML',
}

function safeJson(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function stringRecord(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) return {}
  const out: Record<string, string> = {}
  for (const [key, raw] of Object.entries(value)) {
    if (typeof raw === 'string') out[key] = raw
  }
  return out
}

/**
 * Read the project's manifests: packages, scripts, languages, runtimes.
 *
 * Supports the Node, Python, Go, Rust and PHP ecosystems, because a
 * handover platform that only understands package.json is a Next.js
 * tool, not a handover tool.
 */
export function extractManifest(files: ScanFile[]): ManifestFact {
  const packageManagers = new Set<string>()
  const frameworks = new Set<string>()
  const languages = new Set<string>()
  const runtimeVersions: Record<string, string> = {}
  const dependencies = new Set<string>()
  let scripts: Record<string, string> = {}

  for (const file of files) {
    const name = fileName(file.path).toLowerCase()

    if (name === 'package.json') {
      const json = safeJson(file.text)
      if (!json) continue
      packageManagers.add('npm')

      const deps = {
        ...stringRecord(json.dependencies),
        ...stringRecord(json.devDependencies),
      }
      for (const dep of Object.keys(deps)) dependencies.add(dep)

      const declaredScripts = stringRecord(json.scripts)
      if (Object.keys(declaredScripts).length > 0) scripts = declaredScripts

      const engines = stringRecord(json.engines)
      if (engines.node) runtimeVersions.node = engines.node
    }

    if (name === 'pnpm-lock.yaml') packageManagers.add('pnpm')
    if (name === 'yarn.lock') packageManagers.add('yarn')

    if (name === 'requirements.txt') {
      packageManagers.add('pip')
      for (const line of file.text.split(/\r?\n/)) {
        const dep = line.trim().split(/[=<>~!\[;#]/)[0]?.trim()
        if (dep && !dep.startsWith('-')) dependencies.add(dep)
      }
    }

    if (name === 'pyproject.toml') {
      packageManagers.add(file.text.includes('[tool.poetry]') ? 'poetry' : 'pip')
      for (const match of file.text.matchAll(/^\s*([A-Za-z0-9_.-]+)\s*=\s*["^~>=]/gm)) {
        const dep = match[1]
        if (dep && dep !== 'python') dependencies.add(dep)
      }
      const python = file.text.match(/python\s*=\s*["']([^"']+)["']/)
      if (python?.[1]) runtimeVersions.python = python[1]
    }

    if (name === 'go.mod') {
      packageManagers.add('go modules')
      const version = file.text.match(/^go\s+([\d.]+)/m)
      if (version?.[1]) runtimeVersions.go = version[1]
    }

    if (name === 'cargo.toml') packageManagers.add('cargo')
    if (name === 'composer.json') packageManagers.add('composer')

    const ext = extensionOf(file.path)
    const language = EXTENSION_LANGUAGES[ext]
    if (language) languages.add(language)
  }

  for (const dep of dependencies) {
    for (const hint of FRAMEWORK_HINTS) {
      if (hint.dep.test(dep)) frameworks.add(hint.label)
    }
  }

  return {
    packageManagers: [...packageManagers].sort(),
    frameworks: [...frameworks].sort(),
    languages: [...languages].sort(),
    runtimeVersions,
    scripts,
    dependencyCount: dependencies.size,
    dependencies: [...dependencies].sort().slice(0, 200),
  }
}
