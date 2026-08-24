import 'server-only'

import { z } from 'zod'
import { aiLimits, serverEnv } from '@/lib/env'

/**
 * The Groq client.
 *
 * Server-only. The key is read from the environment and never reaches
 * the browser; the model id comes from configuration, never a literal.
 */

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'

/** Two retries, then a clear error. No silent fallback to fake output. */
const MAX_ATTEMPTS = 3
const REQUEST_TIMEOUT_MS = 45_000

export type AiFailureCode = 'rate_limited' | 'timeout' | 'invalid_response' | 'upstream' | 'config'

export class AiError extends Error {
  readonly code: AiFailureCode
  readonly retryAfterSeconds?: number

  constructor(code: AiFailureCode, message: string, retryAfterSeconds?: number) {
    super(message)
    this.name = 'AiError'
    this.code = code
    if (retryAfterSeconds !== undefined) this.retryAfterSeconds = retryAfterSeconds
  }
}

export type ChatMessage = { role: 'system' | 'user'; content: string }

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function parseRetryAfter(header: string | null): number | null {
  if (!header) return null
  const seconds = Number.parseFloat(header)
  if (Number.isFinite(seconds)) return Math.min(seconds, 60)
  const date = Date.parse(header)
  if (Number.isFinite(date)) {
    return Math.min(Math.max(0, (date - Date.now()) / 1000), 60)
  }
  return null
}

async function callGroq(messages: ChatMessage[], attempt: number): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${serverEnv.groqApiKey}`,
      },
      body: JSON.stringify({
        model: serverEnv.groqModel,
        messages,
        temperature: 0.2,
        // max_tokens is RESERVED against the tokens-per-minute quota, not
        // just spent. On Groq's free tier (8000 TPM) an over-generous
        // ceiling gets the request rejected with 413 before it runs.
        // Leave room for the prompt.
        max_tokens: aiLimits.maxOutputTokens,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      // Read only the machine-readable code. The message field can echo
      // request content, so it never reaches a log or a user.
      let upstreamCode = ''
      try {
        const body: unknown = await response.clone().json()
        const code = (body as { error?: { code?: unknown } })?.error?.code
        if (typeof code === 'string') upstreamCode = code
      } catch {
        // Non-JSON error body; the status alone will have to do.
      }

      // 413 with rate_limit_exceeded is a quota refusal, not a bad
      // request: the payload was fine, the minute was full.
      const isQuota =
        response.status === 429 ||
        upstreamCode === 'rate_limit_exceeded' ||
        upstreamCode === 'tokens'

      if (isQuota) {
        const retryAfter = parseRetryAfter(response.headers.get('retry-after'))
        throw new AiError('rate_limited', 'Groq quota reached', retryAfter ?? 2 ** attempt)
      }

      if (upstreamCode === 'json_validate_failed') {
        throw new AiError('invalid_response', 'Model could not produce valid JSON')
      }

      throw new AiError('upstream', `Groq responded with ${response.status}`)
    }

    const payload: unknown = await response.json()
    const parsed = z
      .object({
        choices: z
          .array(z.object({ message: z.object({ content: z.string() }) }))
          .min(1),
      })
      .safeParse(payload)

    if (!parsed.success) throw new AiError('invalid_response', 'Unexpected Groq envelope')

    return parsed.data.choices[0]!.message.content
  } catch (error) {
    if (error instanceof AiError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AiError('timeout', 'Groq request timed out')
    }
    throw new AiError('upstream', 'Could not reach Groq')
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Ask the model for JSON matching a schema.
 *
 * Retries only what is worth retrying — rate limits, timeouts and
 * transient upstream errors. A response that fails validation is retried
 * once, then surfaced as an error. It is never patched up or replaced
 * with invented data.
 */
export async function completeJson<T>(
  schema: z.ZodType<T>,
  messages: ChatMessage[],
): Promise<T> {
  const totalChars = messages.reduce((sum, message) => sum + message.content.length, 0)
  if (totalChars > aiLimits.maxInputChars) {
    throw new AiError(
      'config',
      `Prompt of ${totalChars} chars exceeds AI_MAX_INPUT_CHARS`,
    )
  }

  let lastError: AiError | null = null

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const raw = await callGroq(messages, attempt)

      let json: unknown
      try {
        json = JSON.parse(raw)
      } catch {
        throw new AiError('invalid_response', 'Model did not return JSON')
      }

      const parsed = schema.safeParse(json)
      if (!parsed.success) {
        throw new AiError(
          'invalid_response',
          `Model JSON failed validation: ${parsed.error.issues[0]?.path.join('.') ?? 'unknown field'}`,
        )
      }

      return parsed.data
    } catch (error) {
      lastError = error instanceof AiError ? error : new AiError('upstream', 'AI call failed')

      const retryable =
        lastError.code === 'rate_limited' ||
        lastError.code === 'timeout' ||
        lastError.code === 'upstream' ||
        lastError.code === 'invalid_response'

      if (!retryable || attempt === MAX_ATTEMPTS) break

      const waitSeconds = lastError.retryAfterSeconds ?? 2 ** (attempt - 1)
      await sleep(Math.min(waitSeconds * 1000, 10_000))
    }
  }

  throw lastError ?? new AiError('upstream', 'AI call failed')
}
