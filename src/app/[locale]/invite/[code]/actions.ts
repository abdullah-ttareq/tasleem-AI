'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getViewer } from '@/lib/auth/session'
import { hashCode, isWellFormedCode, normalizeCode } from '@/features/invites/codes'
import { serverEnv } from '@/lib/env'
import { defaultLocale, isLocale } from '@/i18n/routing'
import type { ProjectRole } from '@/types/database'

export type InviteState = { error?: string }

export type InvitePreview =
  | { ok: true; projectName: string; role: Exclude<ProjectRole, 'seller'>; expiresAt: string }
  | { ok: false; error: string }

/**
 * Look up an invite by its code.
 *
 * Only the hash is compared, so the stored row never contains anything
 * that could be replayed as a code.
 */
export async function previewInvite(rawCode: string): Promise<InvitePreview> {
  if (!isWellFormedCode(rawCode)) return { ok: false, error: 'malformed' }

  const supabase = await createClient()
  const codeHash = hashCode(rawCode, serverEnv.inviteCodePepper)

  // The reader is anonymous at this point, so RLS would hide the row.
  // A security definer function returns just enough to preview.
  const { data } = await supabase
    .rpc('preview_invite', { p_code_hash: codeHash })
    .maybeSingle<{
      out_project_name: string
      out_role: Exclude<ProjectRole, 'seller'>
      out_expires_at: string
      out_outcome: string
    }>()

  if (!data || data.out_outcome === 'unknown') return { ok: false, error: 'unknown' }
  if (data.out_outcome !== 'ok') return { ok: false, error: data.out_outcome }

  return {
    ok: true,
    projectName: data.out_project_name,
    role: data.out_role,
    expiresAt: data.out_expires_at,
  }
}

export async function acceptInvite(
  _prev: InviteState,
  formData: FormData,
): Promise<InviteState> {
  const parsed = z
    .object({ code: z.string().max(40), locale: z.string() })
    .safeParse({ code: formData.get('code'), locale: formData.get('locale') })

  if (!parsed.success) return { error: 'malformed' }

  const locale = isLocale(parsed.data.locale) ? parsed.data.locale : defaultLocale
  const code = normalizeCode(parsed.data.code)

  if (!isWellFormedCode(code)) return { error: 'malformed' }

  const viewer = await getViewer()
  if (!viewer) {
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/invite/${code}`)}`)
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .rpc('redeem_invite', { p_code_hash: hashCode(code, serverEnv.inviteCodePepper) })
    .maybeSingle<{
      out_project_id: string | null
      out_role: ProjectRole | null
      out_outcome: string
    }>()

  if (error || !data) return { error: 'unknown' }
  if (data.out_outcome !== 'accepted' && data.out_outcome !== 'already_member') {
    return { error: data.out_outcome }
  }

  revalidatePath('/', 'layout')
  const portal = data.out_role === 'technician' ? 'tech' : 'client'
  redirect(`/${locale}/p/${data.out_project_id}/${portal}`)
}
