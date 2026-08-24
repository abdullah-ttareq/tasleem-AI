/**
 * Hard limits for ZIP scanning.
 *
 * These are enforced inside the worker before any file content is read.
 * See docs/architecture.md §6.
 */

export const LIMITS = {
  /** Largest archive accepted, compressed. */
  maxArchiveBytes: 50 * 1024 * 1024, // 50 MB
  /** Largest total size after inflation. Guards against zip bombs. */
  maxInflatedBytes: 300 * 1024 * 1024, // 300 MB
  /** Inflated ÷ compressed. A ratio above this is a bomb, not a project. */
  maxInflationRatio: 100,
  /** Largest number of entries walked. */
  maxEntries: 12_000,
  /** Largest single file whose contents we read. Beyond this there is no
   *  analytical value, only memory cost. */
  maxFileBytes: 1024 * 1024, // 1 MB
  /** Longest path accepted. */
  maxPathLength: 512,
} as const

/**
 * Directories skipped at any depth. These names are unambiguous — a
 * folder called `node_modules` is never hand-written source.
 */
export const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  '__pycache__',
  '.venv',
  '.tox',
  '.gradle',
  '.idea',
  '.vscode',
  '__MACOSX',
])

/**
 * Build-output names skipped only near the archive root.
 *
 * `build/` at the top is compiled output; `src/lib/build/` is very
 * likely real source. Skipping these at any depth silently drops code
 * the scan is supposed to read.
 */
export const ROOT_ONLY_SKIPPED_DIRECTORIES = new Set([
  'dist',
  'build',
  'out',
  'coverage',
  'vendor',
  'target',
  'venv',
  'env',
  'public',
])

/**
 * How deep a segment may sit and still count as "root".
 *
 * Archives usually carry one wrapping folder (`my-project/dist/...`),
 * so index 0 and 1 both count.
 */
export const ROOT_DEPTH = 1

/**
 * Files that may contain secret values. These are never opened —
 * not read, not hashed, not counted as text. ADR-0001.
 */
export const SECRET_FILE_PATTERNS: RegExp[] = [
  /(^|\/)\.env$/i,
  /(^|\/)\.env\.(?!example$|sample$|template$)[^/]*$/i,
  /(^|\/)\.npmrc$/i,
  /(^|\/)\.netrc$/i,
  /(^|\/)\.pgpass$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/i,
  /(^|\/)credentials(\.json)?$/i,
  /(^|\/)service-account.*\.json$/i,
  /(^|\/)secrets?\.(json|ya?ml|toml)$/i,
  /\.(pem|key|p12|pfx|jks|keystore|ppk|asc|gpg)$/i,
]

/**
 * Templates that carry variable NAMES but no real values. Read for the
 * left-hand side of each assignment only.
 */
export const ENV_TEMPLATE_PATTERNS: RegExp[] = [
  /(^|\/)\.env\.example$/i,
  /(^|\/)\.env\.sample$/i,
  /(^|\/)\.env\.template$/i,
  /(^|\/)env\.example$/i,
  /(^|\/)\.env\.example\.[^/]+$/i,
]

/** Binary and executable extensions. Rejected outright — never inflated. */
export const BLOCKED_EXTENSIONS = new Set([
  // executables and libraries
  'exe', 'dll', 'so', 'dylib', 'bin', 'msi', 'app', 'deb', 'rpm',
  'jar', 'war', 'class', 'wasm', 'pyc', 'pyo', 'o', 'a', 'lib', 'obj',
  // archives
  'zip', 'tar', 'gz', 'bz2', 'xz', '7z', 'rar', 'iso', 'dmg',
  // media
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'icns',
  'svg', 'mp3', 'mp4', 'wav', 'ogg', 'webm', 'mov', 'avi', 'mkv', 'flac',
  // fonts and documents
  'woff', 'woff2', 'ttf', 'otf', 'eot', 'pdf', 'psd', 'ai', 'sketch',
  // data blobs
  'db', 'sqlite', 'sqlite3', 'mdb', 'dat', 'pack', 'idx',
])

/** Extensions worth reading as source or configuration. */
export const TEXT_EXTENSIONS = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts',
  'py', 'rb', 'go', 'rs', 'java', 'kt', 'php', 'cs', 'swift', 'scala',
  'sh', 'bash', 'zsh', 'ps1',
  'json', 'jsonc', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'properties',
  'md', 'mdx', 'txt', 'rst',
  'sql', 'prisma', 'graphql', 'gql',
  'html', 'css', 'scss', 'sass', 'less',
  'xml', 'gitignore', 'dockerignore', 'editorconfig', 'lock',
])

/** Files worth reading regardless of extension. */
export const NOTABLE_FILENAMES = new Set([
  'package.json',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'requirements.txt',
  'pyproject.toml',
  'pipfile',
  'poetry.lock',
  'gemfile',
  'go.mod',
  'cargo.toml',
  'composer.json',
  'dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'vercel.json',
  'netlify.toml',
  'railway.json',
  'fly.toml',
  'procfile',
  'makefile',
  'readme',
  'readme.md',
  'license',
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
  'tsconfig.json',
  '.env.example',
  '.env.sample',
])
