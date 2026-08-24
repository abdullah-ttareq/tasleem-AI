/**
 * Row shapes for the tables this app reads and writes.
 *
 * Hand-written rather than generated so the build does not depend on a
 * live database. Keep in step with supabase/migrations/*.sql.
 */

import type { Localized } from '@/lib/i18n/localized'

export type ProjectRole = 'seller' | 'client' | 'technician'

export type ReadinessStatusRow = 'draft' | 'scanning' | 'needs_action' | 'ready' | 'approved'

export type InviteStatus =
  | 'not_sent'
  | 'sent'
  | 'opened'
  | 'accepted'
  | 'revoked'
  | 'expired'

export type FactSourceRow = 'parsed' | 'inferred'

export type ProfileRow = {
  id: string
  full_name: string
  locale: 'ar' | 'en'
  created_at: string
}

export type OrganizationRow = {
  id: string
  name: string
  support_email: string | null
  default_support_days: number
  created_at: string
}

export type ClientRow = {
  id: string
  organization_id: string
  name: string
  contact_name: string | null
  contact_email: string | null
  created_at: string
}

export type ProjectRow = {
  id: string
  organization_id: string
  client_id: string | null
  name: string
  reference_code: string
  source: 'zip'
  stack: string[]
  readiness_score: number
  readiness_status: ReadinessStatusRow
  rubric_version: string | null
  score_computed_at: string | null
  support_ends_on: string | null
  last_scanned_at: string | null
  created_by: string
  created_at: string
}

export type InviteRow = {
  id: string
  project_id: string
  code_hash: string
  code_prefix: string
  role: Exclude<ProjectRole, 'seller'>
  recipient_name: string | null
  recipient_email: string | null
  status: InviteStatus
  expires_at: string
  sent_at: string | null
  opened_at: string | null
  accepted_at: string | null
  accepted_by: string | null
  revoked_at: string | null
  created_by: string
  created_at: string
}

export type ScanRow = {
  id: string
  project_id: string
  status: 'running' | 'done' | 'failed'
  content_hash: string | null
  archive_name: string | null
  archive_bytes: number | null
  files_scanned: number
  files_skipped: number
  languages: string[]
  facts: Record<string, unknown>
  ai_status: 'none' | 'ok' | 'failed' | 'rate_limited'
  ai_error: string | null
  started_at: string
  finished_at: string | null
  error_message: string | null
  triggered_by: string | null
  created_at: string
}

export type DetectedServiceRow = {
  id: string
  project_id: string
  scan_id: string
  service_key: string
  name: string
  category: string
  evidence_path: string | null
  evidence_line: number | null
  evidence_snippet: string | null
  source: FactSourceRow
  summary_i18n: Localized | null
  created_at: string
}

export type EnvVarRow = {
  id: string
  project_id: string
  scan_id: string
  name: string
  is_sensitive: boolean
  is_public: boolean
  found_in_path: string | null
  found_in_line: number | null
  created_at: string
}

export type ApiRouteRow = {
  id: string
  project_id: string
  scan_id: string
  method: string
  path: string
  auth_mode: string | null
  file_path: string | null
  source: FactSourceRow
  created_at: string
}

export type OpenQuestionRow = {
  id: string
  project_id: string
  kind: 'interview' | 'escalation'
  question_key: string | null
  question_i18n: Localized
  why_i18n: Localized | null
  segment_key: string | null
  asked_by: string | null
  status: 'pending' | 'answered' | 'dismissed'
  answer: string | null
  answered_by: string | null
  answered_at: string | null
  indexed_at: string | null
  created_at: string
}

export type ReadinessSegmentRow = {
  id: string
  project_id: string
  segment_key: string
  score: number
  weight: number
  reasons: { code: string; delta: number }[]
  rubric_version: string
  computed_at: string
}

export type BlockerRow = {
  id: string
  project_id: string
  blocker_key: string
  text_i18n: Localized
  owner_side: 'developer' | 'client'
  severity: 'critical' | 'warn'
  segment_key: string | null
  resolved_at: string | null
  created_at: string
}

export type OwnershipRow = {
  id: string
  project_id: string
  service_key: string
  name: string
  category: string | null
  cost_label: string | null
  cost_monthly: number | null
  currency: string
  owner_side: 'developer' | 'client'
  impact_i18n: Localized | null
  transferred_at: string | null
  transferred_by: string | null
  created_at: string
}

export type ChecklistItemRow = {
  id: string
  project_id: string
  item_key: 'docs' | 'cost' | 'accounts' | 'backup' | 'support'
  sort_order: number
  approved_at: string | null
  approved_by: string | null
  created_at: string
}

export type DocumentRow = {
  id: string
  project_id: string
  scan_id: string | null
  section_key: string
  audience: 'client' | 'technician' | 'both'
  title_i18n: Localized
  body_i18n: Localized
  status: 'draft' | 'needs_review' | 'approved'
  sort_order: number
  updated_at: string
  created_at: string
}

export type ChatMessageRow = {
  id: string
  project_id: string
  user_id: string
  portal: 'seller' | 'client' | 'technician'
  role: 'user' | 'assistant'
  content: string
  citations: {
    path: string | null
    lineStart: number | null
    lineEnd: number | null
    snippet: string
    method: FactSourceRow
  }[]
  escalated: boolean
  question_id: string | null
  created_at: string
}

export type KnowledgeSearchRow = {
  id: string
  kind: 'file' | 'document' | 'answer'
  path: string | null
  line_start: number | null
  line_end: number | null
  content: string
  rank: number
}
