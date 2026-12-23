import { type CommunityRole } from '@/lib/community-roles'

// Shared types for the circle DETAIL page and its layout modules. Extracted so the page,
// the request-scoped context (active-circle.ts), and every circle module read one shape.

export type CircleDetail = {
  /** `circles.access` as stored; read it through asCircleAccess. */
  access?: string | null
  id: string
  name: string
  slug: string
  about: string | null
  image_url: string | null
  type: 'in-person' | 'online'
  member_count: number
  member_cap: number
  status: string
  resonance_public: boolean
  latitude: number | null
  longitude: number | null
  neighborhood: string | null
  city: string | null
  host: { id: string; display_name: string; handle: string; avatar_url: string | null } | null
  /** The owning Space, for the "Part of <Space>" pill. Null on a personal (root) Circle. */
  space?: { slug: string; name: string; brand_name: string | null; type: string; cover_image_url?: string | null; brand_logo_url?: string | null } | null
  /** `circles.space_id` (ADR-857). Already selected by `loadCircleShell`. Root on a personal Circle. */
  space_id?: string | null
  hub: {
    id: string
    name: string
    slug: string
    nexus: {
      id: string
      name: string
      slug: string
      outpost: { id: string; name: string; region: { name: string } | null } | null
    } | null
  } | null
  /** Raw jsonb holding the per-circle Page-text override ({ text }); freed for this use by ADR-406. */
  sidebar_order?: unknown
}

export type MemberRow = {
  id: string
  volunteer_role: CommunityRole | null
  joined_at: string
  profile: {
    id: string
    display_name: string
    handle: string
    avatar_url: string | null
    community_role: CommunityRole
    /** Entitlement tier — drives endorsement (PB.1i: flair keys off the tier, not the role). */
    membership_tier: string | null
    current_season_rank: string | null
    current_streak: number
    achievement_count: number
  }
}

/** A circle's "this week's practice" (host-assigned), as the modules need it. */
export type CirclePractice = { id: string; title: string; description: string | null }

/** A journey the host can start a run of, for the journey-run module. */
export type RunnableJourney = { id: string; title: string; slug: string; emoji: string | null }
