import 'server-only'

// CHEMISTRY ON A SPACE'S PROJECT (Birth Chart Resonance S1, owner 2026-12-17; LIVE-4406). The Team chemistry
// panel (lib/team/project-chemistry.ts), offered to a Space's own admins over the Space's own team. Behind
// CHART_RESONANCE_MEMBERS_ENABLED (off), because Space people are members. Only people who chose all three of
// Use my chart, Birth Chart Resonance and the profile chip count: anyone else is simply not in it. Names link to
// member profiles; nothing says who has room, because a Space's loads are not known here. Suggestions only.

import { getMatchPrefsFor } from '@/lib/match/prefs'
import { skyForMatching } from '@/lib/astrology/chart-chip'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import type { SpaceTeamMember } from '@/lib/spaces/content-data'
import { projectChemistry, type ProjectChemistry } from './project-chemistry'
import type { TeamAstro, TeamCard } from './team-core'

const card = (m: SpaceTeamMember): TeamCard => ({
  id: m.profileId, pending: false, name: m.name, handle: m.handle, avatarUrl: m.avatarUrl, lastSeenAt: null,
  group: 'collaborator', position: '', crmHref: '', todos: { open: 0, overdue: 0, next: [] },
  projects: { open: 0, overdue: 0, list: [] }, deals: { open: 0, todos: 0 }, spaces: [], libraryRoles: [],
  worksWith: [], astro: null, chemistry: [], humanDesign: null,
})

export async function loadSpaceProjectChemistry(team: SpaceTeamMember[], onProject: readonly (string | null)[]): Promise<ProjectChemistry | null> {
  if (!chartResonanceMembersOn() || team.length === 0) return null
  const prefs = await getMatchPrefsFor(team.map((m) => m.profileId))
  const astro = new Map<string, TeamAstro>()
  const cards: TeamCard[] = []
  for (const m of team) {
    const p = prefs.get(m.profileId)
    if (!p || !p.astrologyOptIn || !p.chartResonanceOptIn || !p.chartPublic || !p.birthSky) continue
    astro.set(m.profileId, { chart: p.natalChart, sun: null, sky: skyForMatching(p.birthSky, p.birthData), birthDate: p.birthData?.date ?? null })
    cards.push(card(m))
  }
  const handleOf = new Map(team.map((m) => [m.profileId, m.handle]))
  const href = (id: string) => (handleOf.get(id) ? `/people/${handleOf.get(id)}` : '/people')
  return projectChemistry({ cards }, astro, onProject, { personHref: href, pairHref: (a) => href(a), showLoad: false })
}
