// Frequency's subscriber series (per-persona and /subscribe nurture, ADR-131). EMAIL-203 moved the editing into the
// Email app's Sequences on the root Space; EMAIL-214 retired the old step designer. Someone the app opens for goes
// straight there. Anyone else on this admin page sees how the series are doing and who can change them, never an
// editor: the series are written in one place.

import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { EmptyState } from '@/components/ui/empty-state'
import { Mail, Users, Send } from 'lucide-react'
import { listSequencesWithStats } from '@/lib/nurture/store'
import { redirect } from 'next/navigation'
import { rootEmailAppSlug } from '@/lib/spaces/email-app'

export const metadata = { title: 'Nurture · Admin' }

export const dynamic = 'force-dynamic'

export default async function NurturePage() {
  // EMAIL-203: with the Email app on for this viewer, Frequency's subscriber series live in its Sequences.
  const appSlug = await rootEmailAppSlug()
  if (appSlug) redirect(`/spaces/${appSlug}/email/sequences`)
  const stats = await listSequencesWithStats()
  const totalActive = stats.reduce((n, s) => n + s.activeEnrollments, 0)
  const liveSequences = stats.filter((s) => s.sequence.enabled).length
  const steps = stats.reduce((n, s) => n + s.steps.length, 0)

  return (
    <AdminTemplate
      eyebrow="People & Messages"
      title="Marketing"
      description="When someone signs up with a persona or confirms on /subscribe, they get a few timed emails that warm them up. Consent-gated; every send carries an unsubscribe."
    >
      <AdminFamilyTabs page="/admin/marketing/nurture" />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <StatCard label="Live series" value={liveSequences} icon={Mail} />
        <StatCard label="In a series now" value={totalActive} icon={Users} />
        <StatCard label="Emails in the series" value={steps} icon={Send} />
      </div>

      <EmptyState
        variant="permission"
        title="These emails are written in Email."
        description="Frequency's sign-up series live in Email, under Sequences on Frequency's own Space. Only its email managers can open it; ask an owner for access."
      />
    </AdminTemplate>
  )
}
