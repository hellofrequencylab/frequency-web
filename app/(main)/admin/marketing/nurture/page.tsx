// Per-persona nurture builder (ADR-131, Entry Points Phase 3). In the /marketing
// workspace (layout gates admin/staff). One sequence per persona; timed email steps
// auto-sent to captured leads of that persona.

import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { Mail, Users, Send } from 'lucide-react'
import { listPersonas } from '@/lib/onboarding/personas'
import { SUBSCRIBE_NURTURE_CARD, SUBSCRIBE_NURTURE_KEY } from '@/lib/nurture/subscribe'
import { listSequencesWithStats } from '@/lib/nurture/store'
import { starterRows } from '@/lib/entity-blocks/layout'
import { upgradeLayout } from '@/lib/entity-blocks/node-tree'
import { renderPathEnabled } from '@/lib/platform-flags'
import { NurtureManager, type PersonaRow } from './nurture-client'
import { redirect } from 'next/navigation'
import { rootEmailAppSlug } from '@/lib/spaces/email-app'

export const metadata = { title: 'Nurture · Admin' }

export const dynamic = 'force-dynamic'

export default async function NurturePage() {
  // EMAIL-203: with the Email app on for this viewer, Frequency's subscriber series live in its Sequences.
  const appSlug = await rootEmailAppSlug()
  if (appSlug) redirect(`/spaces/${appSlug}/email/sequences`)
  const stats = await listSequencesWithStats()
  // Behind render_path_email the step designer runs on node documents (a legacy body is upgraded in memory).
  const emailNodes = await renderPathEnabled('email')
  const byPersona = new Map(stats.map((s) => [s.sequence.persona, s]))

  // The /subscribe series is keyed outside the persona list, so it gets its own card after the personas.
  const cards = [...listPersonas().map((p) => ({ id: p.id as string, label: p.label, emoji: p.emoji, pitch: p.pitch }))]
  if (byPersona.has(SUBSCRIBE_NURTURE_KEY)) cards.push({ id: SUBSCRIBE_NURTURE_KEY, ...SUBSCRIBE_NURTURE_CARD })

  const rows: PersonaRow[] = cards.map((p) => {
    const s = byPersona.get(p.id)
    return {
      persona: p.id,
      label: p.label,
      emoji: p.emoji,
      pitch: p.pitch,
      sequence: s
        ? {
            id: s.sequence.id,
            enabled: s.sequence.enabled,
            active: s.activeEnrollments,
            completed: s.completedEnrollments,
            steps: s.steps.map((st) => ({
              id: st.id,
              order: st.order,
              delayHours: st.delayHours,
              subject: st.subject,
              body: st.body,
              enabled: st.enabled,
              blockJson: st.blockJson ?? null,
              nodeLayout: emailNodes ? (st.nodeLayout ?? upgradeLayout({ rows: starterRows('email', 'basic') })) : null,
            })),
          }
        : null,
    }
  })

  const totalActive = stats.reduce((n, s) => n + s.activeEnrollments, 0)
  const liveSequences = stats.filter((s) => s.sequence.enabled).length

  return (
    <AdminTemplate
      eyebrow="People & Messages"
      title="Marketing"
      description="When a lead is captured with a persona, they're enrolled in that persona's nurture sequence, a few timed emails that warm them up. Consent-gated; every send carries an unsubscribe."
    >
      <AdminFamilyTabs page="/admin/marketing/nurture" />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <StatCard label="Live sequences" value={liveSequences} icon={Mail} />
        <StatCard label="In a sequence now" value={totalActive} icon={Users} />
        <StatCard label="Personas" value={rows.length} icon={Send} />
      </div>

      <NurtureManager rows={rows} />
    </AdminTemplate>
  )
}
