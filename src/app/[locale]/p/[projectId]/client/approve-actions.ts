'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requireViewer } from '@/lib/auth/session'
import { defaultLocale, isLocale } from '@/i18n/routing'

export type ApproveState = { error?: string; ok?: boolean }

/**
 * Approve one checklist item.
 *
 * The client alone may do this. The seller has no UPDATE policy on
 * checklist_items, so a seller attempting this is refused by the
 * database — not merely by a hidden button.
 */
export async function approveItem(
  _prev: ApproveState,
  formData: FormData,
): Promise<ApproveState> {
  const parsed = z
    .object({
      itemId: z.string().uuid(),
      projectId: z.string().uuid(),
      locale: z.string(),
    })
    .safeParse({
      itemId: formData.get('itemId'),
      projectId: formData.get('projectId'),
      locale: formData.get('locale'),
    })

  if (!parsed.success) return { error: 'invalid_input' }

  const viewer = await requireViewer()
  const supabase = await createClient()

  const { error } = await supabase
    .from('checklist_items')
    .update({ approved_at: new Date().toISOString(), approved_by: viewer.userId })
    .eq('id', parsed.data.itemId)

  if (error) return { error: 'not_allowed' }

  const locale = isLocale(parsed.data.locale) ? parsed.data.locale : defaultLocale
  revalidatePath(`/${locale}/p/${parsed.data.projectId}/client`)
  return { ok: true }
}
