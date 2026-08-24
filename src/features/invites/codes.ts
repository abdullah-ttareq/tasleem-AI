import { createHash, randomInt } from 'node:crypto'

/**
 * Invite codes.
 *
 * The full code is shown to the seller once and never stored. What the
 * database holds is a salted hash, so a database leak yields no usable
 * invite. See docs/database-schema.md §3.
 */

/** Ambiguous characters removed: no O/0, I/1, or similar. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const GROUP_LENGTH = 4

export type InviteCodeParts = {
  /** The full code, e.g. TSL-K7M2-9F3T. Shown once, never persisted. */
  code: string
  /** Stored for display and lookup hints. Carries no secret. */
  prefix: string
}

function randomGroup(): string {
  let out = ''
  for (let i = 0; i < GROUP_LENGTH; i += 1) {
    // randomInt is CSPRNG-backed; Math.random would be guessable.
    out += ALPHABET[randomInt(0, ALPHABET.length)]
  }
  return out
}

/** Generate a fresh invite code. */
export function generateInviteCode(): InviteCodeParts {
  const first = randomGroup()
  const second = randomGroup()
  return { code: `TSL-${first}-${second}`, prefix: `TSL-${first}` }
}

/** Case and whitespace are not part of the secret. */
export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '')
}

export function isWellFormedCode(raw: string): boolean {
  return /^TSL-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizeCode(raw))
}

/**
 * Hash a code for storage or lookup.
 *
 * Server-only: the pepper must never reach the browser. A fast hash is
 * appropriate here — the input has ~40 bits of CSPRNG entropy, so
 * offline guessing is not the threat model that matters.
 */
export function hashCode(raw: string, pepper: string): string {
  return createHash('sha256').update(`${normalizeCode(raw)}::${pepper}`).digest('hex')
}

/** Build the shareable link. The origin always comes from configuration. */
export function inviteUrl(code: string, locale: string, appUrl: string): string {
  return `${appUrl.replace(/\/$/, '')}/${locale}/invite/${encodeURIComponent(normalizeCode(code))}`
}

export type InviteFailure = 'unknown' | 'used_by_other' | 'revoked' | 'expired' | 'malformed'
