import 'server-only'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { OrganizationRow, ProfileRow, ProjectRole } from '@/types/database'
import { defaultLocale, type Locale } from '@/i18n/routing'

export type Viewer = {
  userId: string
  email: string
  profile: ProfileRow | null
}

/** The signed-in user, or null. Never throws. */
export async function getViewer(): Promise<Viewer | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle<ProfileRow>()

  return { userId: user.id, email: user.email ?? '', profile: profile ?? null }
}

/** The signed-in user, or a redirect to sign-in. */
export async function requireViewer(locale: Locale = defaultLocale): Promise<Viewer> {
  const viewer = await getViewer()
  if (!viewer) redirect(`/${locale}/login`)
  return viewer
}

/** The caller's workspace. Created by the provisioning trigger at sign-up. */
export async function getOrganization(): Promise<OrganizationRow | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('organizations')
    .select('*')
    .order('created_at')
    .limit(1)
    .maybeSingle<OrganizationRow>()

  return data ?? null
}

/**
 * The caller's role on a project, or null if they have no access.
 *
 * Read from the database, not from anything the client sent. RLS would
 * refuse the underlying rows anyway; this decides which portal to show.
 */
export async function getProjectRole(projectId: string): Promise<ProjectRole | null> {
  const supabase = await createClient()

  const { data: owned } = await supabase
    .from('projects')
    .select('id')
    .eq('id', projectId)
    .maybeSingle<{ id: string }>()

  const { data: membership } = await supabase
    .from('project_members')
    .select('role, revoked_at')
    .eq('project_id', projectId)
    .is('revoked_at', null)
    .maybeSingle<{ role: ProjectRole; revoked_at: string | null }>()

  if (membership?.role) return membership.role
  // Visible through the organization but with no membership row: the seller.
  if (owned) return 'seller'
  return null
}
