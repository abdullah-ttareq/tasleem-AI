'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getOrganization, requireViewer } from '@/lib/auth/session'
import { defaultLocale, isLocale } from '@/i18n/routing'
import type { ClientRow, ProjectRow } from '@/types/database'

export type FormState = { error?: string; ok?: boolean }

const localeField = z.string().transform((v) => (isLocale(v) ? v : defaultLocale))

const clientSchema = z.object({
  name: z.string().trim().min(2, 'name_too_short').max(200),
  contactName: z.string().trim().max(200).optional(),
  contactEmail: z.union([z.string().trim().email('email_invalid').max(320), z.literal('')]),
  locale: localeField,
})

const projectSchema = z.object({
  name: z.string().trim().min(2, 'name_too_short').max(200),
  clientId: z.union([z.string().uuid(), z.literal('')]),
  supportEndsOn: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal('')]),
  locale: localeField,
})

const settingsSchema = z.object({
  name: z.string().trim().min(2, 'name_too_short').max(200),
  supportEmail: z.union([z.string().trim().email('email_invalid').max(320), z.literal('')]),
  defaultSupportDays: z.coerce.number().int().min(1).max(3650),
  locale: localeField,
})

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'invalid_input'
}

export async function createClientRecord(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = clientSchema.safeParse({
    name: formData.get('name'),
    contactName: formData.get('contactName'),
    contactEmail: formData.get('contactEmail') ?? '',
    locale: formData.get('locale'),
  })
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  await requireViewer()
  const organization = await getOrganization()
  if (!organization) return { error: 'no_workspace' }

  const supabase = await createClient()
  const { error } = await supabase.from('clients').insert({
    organization_id: organization.id,
    name: parsed.data.name,
    contact_name: parsed.data.contactName || null,
    contact_email: parsed.data.contactEmail || null,
  })

  if (error) return { error: 'save_failed' }

  revalidatePath(`/${parsed.data.locale}/workspace/clients`)
  return { ok: true }
}

export async function createProject(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = projectSchema.safeParse({
    name: formData.get('name'),
    clientId: formData.get('clientId') ?? '',
    supportEndsOn: formData.get('supportEndsOn') ?? '',
    locale: formData.get('locale'),
  })
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const viewer = await requireViewer()
  const organization = await getOrganization()
  if (!organization) return { error: 'no_workspace' }

  const supabase = await createClient()

  const { data: reference } = await supabase.rpc('next_project_reference')
  const referenceCode =
    typeof reference === 'string' ? reference : `TSL-${Date.now().toString(36).toUpperCase()}`

  const { data, error } = await supabase
    .from('projects')
    .insert({
      organization_id: organization.id,
      client_id: parsed.data.clientId || null,
      name: parsed.data.name,
      reference_code: referenceCode,
      source: 'zip',
      support_ends_on: parsed.data.supportEndsOn || null,
      created_by: viewer.userId,
    })
    .select('id')
    .single<Pick<ProjectRow, 'id'>>()

  if (error || !data) return { error: 'save_failed' }

  // Seed the handover checklist. Without these rows the client portal
  // would render an approval section the client cannot act on.
  await supabase.from('checklist_items').insert(
    (['docs', 'cost', 'accounts', 'backup', 'support'] as const).map((key, index) => ({
      project_id: data.id,
      item_key: key,
      sort_order: index,
    })),
  )

  revalidatePath(`/${parsed.data.locale}/workspace`, 'layout')
  redirect(`/${parsed.data.locale}/workspace/projects/${data.id}`)
}

export async function saveSettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = settingsSchema.safeParse({
    name: formData.get('name'),
    supportEmail: formData.get('supportEmail') ?? '',
    defaultSupportDays: formData.get('defaultSupportDays'),
    locale: formData.get('locale'),
  })
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  await requireViewer()
  const organization = await getOrganization()
  if (!organization) return { error: 'no_workspace' }

  const supabase = await createClient()
  const { error } = await supabase
    .from('organizations')
    .update({
      name: parsed.data.name,
      support_email: parsed.data.supportEmail || null,
      default_support_days: parsed.data.defaultSupportDays,
    })
    .eq('id', organization.id)

  if (error) return { error: 'save_failed' }

  revalidatePath(`/${parsed.data.locale}/workspace`, 'layout')
  return { ok: true }
}

/** Clients belonging to the caller's workspace. RLS scopes the query. */
export async function listClients(): Promise<ClientRow[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('clients')
    .select('*')
    .order('created_at', { ascending: false })
    .returns<ClientRow[]>()
  return data ?? []
}
