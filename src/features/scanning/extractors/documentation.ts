import { extensionOf, fileName, normalizePath } from '../guards'
import type { DocumentationFact, ScanFile } from '../types'

/**
 * Sections a reader needs in order to take a project over. Their
 * presence or absence drives the `documentation` readiness segment.
 */
const EXPECTED_SECTIONS: { key: string; pattern: RegExp }[] = [
  { key: 'install', pattern: /\b(install|setup|getting started|quick ?start|التثبيت|التشغيل)\b/i },
  { key: 'run', pattern: /\b(run|usage|development|dev server|الاستخدام|التشغيل)\b/i },
  { key: 'env', pattern: /\b(environment|env vars?|configuration|\.env|متغيرات)\b/i },
  { key: 'deploy', pattern: /\b(deploy|deployment|production|hosting|النشر)\b/i },
  { key: 'architecture', pattern: /\b(architecture|structure|design|المعمارية|الهيكل)\b/i },
  { key: 'database', pattern: /\b(database|schema|migrations?|قاعدة البيانات)\b/i },
  { key: 'backup', pattern: /\b(backup|restore|recovery|النسخ الاحتياطي|الاستعادة)\b/i },
  { key: 'testing', pattern: /\b(test|testing|الاختبار)\b/i },
]

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

export function extractDocumentation(files: ScanFile[]): DocumentationFact {
  const docFiles: string[] = []
  let readme: ScanFile | null = null
  let hasLicense = false
  let hasContributing = false

  for (const file of files) {
    const name = fileName(file.path).toLowerCase()
    const path = normalizePath(file.path)

    if (name.startsWith('license')) hasLicense = true
    if (name.startsWith('contributing')) hasContributing = true

    if (name.startsWith('readme')) {
      // Prefer the shallowest README — that is the project's front door.
      const depth = path.split('/').length
      const currentDepth = readme ? normalizePath(readme.path).split('/').length : Infinity
      if (depth < currentDepth) readme = file
    }

    const ext = extensionOf(file.path)
    if ((ext === 'md' || ext === 'mdx' || ext === 'rst') && !name.startsWith('readme')) {
      docFiles.push(file.path)
    }
  }

  const readmeText = readme?.text ?? ''
  const sectionsFound = EXPECTED_SECTIONS.filter((section) =>
    section.pattern.test(readmeText),
  ).map((section) => section.key)

  return {
    readmePath: readme?.path ?? null,
    readmeExcerpt: readme ? readmeText.slice(0, 4000) : null,
    readmeWords: countWords(readmeText),
    docFiles: docFiles.sort().slice(0, 50),
    hasLicense,
    hasContributing,
    sectionsFound,
  }
}

export const DOCUMENTATION_SECTION_KEYS = EXPECTED_SECTIONS.map((section) => section.key)
