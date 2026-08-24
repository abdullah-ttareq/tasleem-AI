'use client'

import { useActionState, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Copy, Ticket, UserPlus, Wrench } from 'lucide-react'
import { Badge, Button, Card, EmptyState } from '@/components/ui'
import type { Locale } from '@/i18n/routing'
import { createInvite, revokeInvite, type ActionState } from './actions'
import type { InviteRow } from '@/types/database'

const statusTone = {
  not_sent: 'neutral',
  sent: 'neutral',
  opened: 'primary',
  accepted: 'ok',
  revoked: 'bad',
  expired: 'bad',
} as const

/**
 * Invites.
 *
 * The full code exists only in the response that created it. Once this
 * component loses it, nobody can recover it — the database holds a hash.
 */
export function InvitesPanel({
  projectId,
  locale,
  invites,
}: {
  projectId: string
  locale: Locale
  invites: InviteRow[]
}) {
  const t = useTranslations('project')
  const [state, formAction, busy] = useActionState<ActionState, FormData>(createInvite, {})
  const [copied, setCopied] = useState(false)

  const freshLink = state.ok ? state.message : undefined

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard permission denied: the link stays visible for manual copy.
    }
  }

  return (
    <Card className="p-6">
      <h2 className="mb-4 flex items-center gap-2.5 text-[15px] font-semibold text-tas-ink">
        <Ticket size={17} aria-hidden />
        {t('tabs.invites')}
      </h2>

      <div className="mb-5 flex flex-wrap gap-2.5">
        {(['client', 'technician'] as const).map((role) => (
          <form key={role} action={formAction}>
            <input type="hidden" name="projectId" value={projectId} />
            <input type="hidden" name="role" value={role} />
            <input type="hidden" name="locale" value={locale} />
            <Button type="submit" variant="secondary" size="sm" disabled={busy}>
              {role === 'client' ? (
                <UserPlus size={15} aria-hidden />
              ) : (
                <Wrench size={15} aria-hidden />
              )}
              {role === 'client' ? t('inviteClient') : t('inviteTech')}
            </Button>
          </form>
        ))}
      </div>

      {freshLink && (
        <div className="mb-5 rounded-tas-lg border border-tas-ok bg-tas-ok/5 p-4">
          <p className="text-[13.5px] leading-[1.7] text-tas-ink-2">{t('inviteCreated')}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <code
              dir="ltr"
              className="tas-scroll min-w-0 flex-1 overflow-x-auto rounded-tas-lg border border-tas-border bg-white px-3 py-2 font-mono text-xs whitespace-nowrap text-tas-ink"
            >
              {freshLink}
            </code>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void copy(freshLink)}
            >
              <Copy size={14} aria-hidden />
              {copied ? t('copied') : t('copyLink')}
            </Button>
          </div>
        </div>
      )}

      {invites.length === 0 ? (
        <EmptyState
          icon={<Ticket size={22} aria-hidden />}
          title={t('noInvites')}
          body={t('noInvitesBody')}
        />
      ) : (
        <ul className="flex flex-col">
          {invites.map((invite) => (
            <InviteRowItem
              key={invite.id}
              invite={invite}
              projectId={projectId}
              locale={locale}
            />
          ))}
        </ul>
      )}
    </Card>
  )
}

function InviteRowItem({
  invite,
  projectId,
  locale,
}: {
  invite: InviteRow
  projectId: string
  locale: Locale
}) {
  const t = useTranslations('project')
  const [, formAction, busy] = useActionState<ActionState, FormData>(revokeInvite, {})

  const expired = new Date(invite.expires_at).getTime() <= Date.now()
  const status = expired && invite.status !== 'accepted' ? 'expired' : invite.status
  const dead = status === 'revoked' || status === 'expired'

  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-tas-border-row py-3.5 last:border-b-0">
      <code className="font-mono text-[13px] text-tas-muted" dir="ltr">
        {invite.code_prefix}-••••
      </code>

      <span className="text-sm text-tas-text-2">
        {invite.role === 'client' ? t('inviteClient') : t('inviteTech')}
      </span>

      <Badge tone={statusTone[status]}>
        {t(`inviteStatus.${status}` as 'inviteStatus.not_sent')}
      </Badge>

      <span className="font-mono text-[11px] text-tas-muted" dir="ltr">
        {t('expiresOn')} {invite.expires_at.slice(0, 10)}
      </span>

      {!dead && (
        <form action={formAction} className="ms-auto">
          <input type="hidden" name="inviteId" value={invite.id} />
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="locale" value={locale} />
          <Button type="submit" variant="danger" size="sm" disabled={busy}>
            {t('revoke')}
          </Button>
        </form>
      )}
    </li>
  )
}
