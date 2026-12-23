import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { DashboardTemplate } from '@/components/templates'
import { PageModules } from '@/components/widgets/page-modules'
import { getCurrentSeason } from '@/lib/seasons'

export const metadata = { title: 'Season challenges' }

// Season Challenges — the season's bonus-zap challenges, grouped by difficulty above one KPI band.
// The interior is module-driven (ADR-270/294): the season block self-fetches the viewer's challenge
// progress and an operator can arrange it (Settings ▾ → Page → Layout). The page keeps only its auth
// guard + the Dashboard header and renders <PageModules>.
export default async function ChallengesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) notFound()

  const season = await getCurrentSeason()
  return (
    <DashboardTemplate
      eyebrow={`The Quest · ${season ? `Season ${season.season_number}` : 'This season'}`}
      title="Season challenges"
      description="Complete challenges this season to earn bonus Zaps. Each season runs 13 weeks."
    >
      <PageModules route="/crew/challenges" />
    </DashboardTemplate>
  )
}
