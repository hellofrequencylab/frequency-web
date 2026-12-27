import Link from 'next/link'
import { buttonClasses } from '@/components/ui/button'
import { SectionHeader } from '@/components/ui/section-header'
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
}: {
  slug: string
  spaceId: string
  settings: EmailSettingsData
  /** The owner's sender setup, or null for a teammate (only the owner sets the sender). */
  sender: { domain: string | null; paid: boolean; paidPlan: boolean } | null
  readOnly: boolean
}) {
  const base = `/spaces/${slug}`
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

      <section aria-labelledby="email-look">
        <SectionHeader id="email-look" title="Look" />
        <p className="mb-3 text-body-sm text-muted">Starts from your Space brand. Plain emails skip the frame.</p>
        <div className="flex flex-wrap gap-3">
          <Link href={`${base}/settings/email-style`} className={buttonClasses('secondary', 'md')}>Colors and heading font</Link>
          <Link href={`${base}/marketing`} className={buttonClasses('ghost', 'md')}>Design an email</Link>
        </div>
      </section>

      <section aria-labelledby="email-sender">
        <SectionHeader id="email-sender" title="Sender" />
        <p className="mb-3 text-body-sm text-muted">The name and address people see, and where replies go.</p>
        {sender ? (
          <EmailIdentitySetup spaceId={spaceId} slug={slug} domain={sender.domain} paid={sender.paid} paidPlan={sender.paidPlan} />
        ) : (
          <p className="text-body-sm text-muted">Only the Space owner sets the sender.</p>
        )}
      </section>

      <section aria-labelledby="email-safety">
        <SectionHeader id="email-safety" title="Safety" />
        <p className="mb-3 text-body-sm text-muted">These always hold. You do not need to set them.</p>
        <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
          {EMAIL_SAFETY_RULES.map((r) => (
            <li key={r.title} className="px-4 py-3">
              <p className="text-body-sm font-semibold text-text">{r.title}</p>
              <p className="text-body-sm text-muted">{r.detail}</p>
            </li>
          ))}
        </ul>
      </section>

      {settings.emailOn && (
        <section aria-labelledby="email-switch" className="rounded-card border border-border bg-surface p-5 lift-1">
          <h2 id="email-switch" className="text-card-title text-text">Email is on for this Space</h2>
          <p className="mt-1 mb-4 text-body-sm text-muted">Turning this off stops everything, including sequences.</p>
          {readOnly ? null : <EmailOffSwitch spaceId={spaceId} slug={slug} scheduled={settings.scheduled} sequences={settings.sequences} />}
        </section>
      )}
    </div>
  )
}
