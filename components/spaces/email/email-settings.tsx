import Link from 'next/link'
import { buttonClasses } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import type { EmailColors } from '@/lib/email-studio/render'
import type { OutreachInboxView } from '@/lib/comms/outreach-gmail-core'
import { OutreachInboxes } from '@/components/spaces/automation/outreach-inboxes'
import { EMAIL_SAFETY_RULES, emailOffLine } from '@/lib/spaces/email-settings-core'
import type { EmailSettings as EmailSettingsData } from '@/lib/spaces/email-settings'
import { EmailEnableCard } from './email-enable-card'
import { EmailIdentitySetup } from './email-identity-setup'
import { EmailOffSwitch } from './email-off-switch'

// EMAIL SETTINGS (EMAIL-155, plan 3.6, screens D9 / D9a / D9b / P11). One place for how a Space's email looks,
// who it comes from, the safety rules that always hold, and the switch for the whole Space. Look opens the
// existing Style and Design pages; Sender is the existing identity setup (owner only); turning email off asks
// first. Composed from SectionHeader and button tokens; plain words, no dashes.

export function EmailSettings({
  slug,
  spaceId,
  settings,
  sender,
  readOnly,
  colors,
  inboxes,
}: {
  slug: string
  spaceId: string
  settings: EmailSettingsData
  /** The owner's sender setup, or null for a teammate (only the owner sets the sender). */
  sender: { domain: string | null; paid: boolean; paidPlan: boolean } | null
  readOnly: boolean
  /** The Space's email palette, for the Look card's small preview (EMAIL-180). */
  colors: EmailColors
  /** Staff on the root Space only: the outreach inboxes and whether this caller may turn one back on. */
  inboxes: { list: OutreachInboxView[]; canResume: boolean } | null
}) {
  const base = `/spaces/${slug}`
  // EMAIL-180 (D9): each part is a card, two to a row from laptop width up.
  const card = 'rounded-card border border-border bg-surface p-5 lift-1'
  return (
    <div className="space-y-8">
      {!settings.emailOn && (
        <section aria-labelledby="email-off" className="space-y-4">
          <div className="rounded-card border border-warning bg-warning-bg p-5">
            <h2 id="email-off" className="text-card-title text-text">Email is off for this Space.</h2>
            <p className="mt-1 text-body-sm text-text">{emailOffLine(settings.sequences)}</p>
          </div>
          <EmailEnableCard spaceId={spaceId} slug={slug} readOnly={readOnly} />
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section aria-labelledby="email-look" className={card}>
        <h2 id="email-look" className="text-card-title text-text">Look</h2>
        <div className="mt-3 flex flex-wrap items-start gap-6">
          <div className="min-w-0 flex-1 space-y-4">
            <p className="text-body-sm text-muted">Starts from your Space brand. Plain emails skip the frame.</p>
            <div className="flex flex-wrap gap-3">
              <Link href={`${base}/settings/email-style`} className={buttonClasses('secondary', 'md')}>Colors and heading font</Link>
              <Link href={`${base}/settings/email?view=emails`} className={buttonClasses('ghost', 'md')}>Design an email</Link>
            </div>
          </div>
          {/* A small mail in the Space's own email colors (stored values, not literals in code). */}
          <div aria-hidden="true" className="w-40 shrink-0 rounded-card p-3" style={{ background: colors.canvas }}>
            <div className="space-y-2 rounded-control p-3" style={{ background: colors.surface }}>
              <span className="block h-2 w-3/4 rounded-pill" style={{ background: colors.text }} />
              <span className="block h-1.5 w-full rounded-pill" style={{ background: colors.border }} />
              <span className="block h-1.5 w-4/5 rounded-pill" style={{ background: colors.border }} />
              <span className="mt-1 inline-block h-5 w-20 rounded-pill" style={{ background: colors.primary }} />
            </div>
          </div>
        </div>
      </section>

      {inboxes && (
        <section aria-labelledby="email-inboxes" className={card}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="email-inboxes" className="text-card-title text-text">Sending inboxes</h2>
            <span className="text-meta text-muted">Staff only</span>
          </div>
          <p className="mt-1 mb-3 text-body-sm text-muted">New inboxes warm up slowly. One that bounces too much pauses until someone turns it back on.</p>
          <OutreachInboxes slug={slug} inboxes={inboxes.list} canResume={inboxes.canResume} />
        </section>
      )}

      <section aria-labelledby="email-sender" className={card}>
        <h2 id="email-sender" className="text-card-title text-text">Sender</h2>
        <p className="mt-1 mb-3 text-body-sm text-muted">The name and address people see, and where replies go.</p>
        {sender ? (
          <EmailIdentitySetup spaceId={spaceId} slug={slug} domain={sender.domain} paid={sender.paid} paidPlan={sender.paidPlan} />
        ) : (
          <p className="text-body-sm text-muted">Only the Space owner sets the sender.</p>
        )}
      </section>

      <section aria-labelledby="email-safety" className={card}>
        <h2 id="email-safety" className="text-card-title text-text">Safety</h2>
        <p className="mt-1 mb-3 text-body-sm text-muted">These always hold. You do not need to set them.</p>
        <ul className="divide-y divide-border">
          {EMAIL_SAFETY_RULES.map((r) => (
            <li key={r.title} className="flex items-start justify-between gap-4 py-3">
              <span className="min-w-0">
                <span className="block text-body-sm font-semibold text-text">{r.title}</span>
                <span className="block text-body-sm text-muted">{r.detail}</span>
              </span>
              <Badge tone="success">Always on</Badge>
            </li>
          ))}
          {settings.emailOn && (
            <li className="space-y-3 py-3">
              <span className="block">
                <span id="email-switch" className="block text-body-sm font-semibold text-text">Email is on for this Space</span>
                <span className="block text-body-sm text-muted">Turning this off stops everything, including sequences.</span>
              </span>
              {readOnly ? null : <EmailOffSwitch spaceId={spaceId} slug={slug} scheduled={settings.scheduled} sequences={settings.sequences} />}
            </li>
          )}
        </ul>
      </section>
      </div>
    </div>
  )
}
