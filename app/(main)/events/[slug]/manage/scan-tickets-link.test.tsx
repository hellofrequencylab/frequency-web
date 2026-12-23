// MANAGE SHOWS "SCAN TICKETS" ONLY WHEN THE DOOR OPENS FOR THE VIEWER (decision 1A).
//
// Manage opens for anyone with event.editSettings. The door has a narrower rule
// (lib/events/door-access.ts): the host, an accepted cohost, and Space staff who hold Events. So an
// editor of a Space that asks more than an editor for Events manages the event and cannot scan, and
// a button that led them to a refusal was the gap. Rendered through the REAL page and the REAL door
// rule. The tables, the capability answer and the page's data sections are faked.
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const STUDIO = id(100)
const OPEN_STUDIO = id(1) // Sample Studio's event
const POTLUCK = id(2) // a personal event, under no Space
const HOST = id(10)
const EDITOR = id(11)
const MODERATOR = id(12)
const OWNER = id(14)

const db = vi.hoisted(() => ({
  me: null as string | null,
  events: [] as Record<string, unknown>[],
  cohosts: [] as Record<string, unknown>[],
  spaces: new Map<string, unknown>(),
  seats: new Map<string, unknown>(),
  manages: true,
}))

vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => db.me, getCallerProfile: async () => null }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const filters: [string, unknown][] = []
      const rows = () => (table === 'events' ? db.events : table === 'event_cohosts' ? db.cohosts : [])
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (filters.push([column, value]), query),
        maybeSingle: async () => ({ data: rows().find((row) => filters.every(([c, v]) => row[c] === v)) ?? null, error: null }),
      }
      return query
    },
  }),
}))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (spaceId: string) => db.spaces.get(spaceId) ?? null }))
vi.mock('@/lib/spaces/membership', async () => ({
  ...(await import('@/lib/spaces/membership-core')),
  readSpaceMembershipFresh: async (spaceId: string, profileId: string) => db.seats.get(spaceId + '/' + profileId) ?? null,
}))
vi.mock('@/lib/core/load-capabilities', () => ({
  getEventCapabilities: async () => new Set(db.manages ? ['event.editSettings'] : []),
}))
vi.mock('@/lib/events/host-space', () => ({ resolveHostingSpaceIdFromRow: async (row: { space_id?: string | null; host_space_id?: string | null }) => [row.host_space_id, row.space_id].find(Boolean) ?? null }))
vi.mock('@/lib/threads/team', () => ({ spaceTeamIds: async () => new Set<string>(), spaceTeamPeople: async () => [] }))
// The frame and the data sections are not what this test is about. The frame keeps the page's own
// action row, which is where the button lives.
vi.mock('@/components/templates', () => ({
  DashboardTemplate: ({ actions, children }: { actions?: ReactNode; children?: ReactNode }) => (
    <main>
      <div data-actions>{actions}</div>
      {children}
    </main>
  ),
}))
vi.mock('@/components/threads/item-thread', () => ({ ItemThread: () => null }))
vi.mock('@/components/admin/modules/event-settings-module', () => ({ EventSettingsModule: () => null }))
vi.mock('./sections', () => ({
  HomeStatsStrip: () => null,
  RsvpBreakdownSection: () => null,
  RosterSection: () => null,
  InvitedGuestsSection: () => null,
  ApprovalsSection: () => null,
  FollowUpSection: () => null,
  QuestionnaireSection: () => null,
  TicketTiersSection: () => null,
  DispatchesSection: () => null,
}))
vi.mock('./event-member-viewer', () => ({ EventMemberViewer: () => null }))
vi.mock('./broadcast-section', () => ({ EventBroadcastSection: () => null }))
vi.mock('./refunds-owed', () => ({ RefundsOwedNotice: () => null }))
vi.mock('./event-danger-zone', () => ({ EventDangerZone: () => null }))
vi.mock('./door-section', () => ({ EventDoorSection: () => null }))

import ManageEventPage from './page'

async function manage(slug: string): Promise<string> {
  return renderToStaticMarkup(await ManageEventPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) }))
}
const studio = (featureRoles: unknown, over: Record<string, unknown> = {}) =>
  db.spaces.set(STUDIO, { id: STUDIO, ownerProfileId: OWNER, status: 'active', featureRoles, entitlements: {}, ...over })

beforeEach(() => {
  db.me = HOST
  db.manages = true
  db.events = [
    { id: OPEN_STUDIO, slug: 'open-studio', title: 'Open studio', is_cancelled: false, host_id: HOST, space_id: STUDIO, host_space_id: STUDIO },
    { id: POTLUCK, slug: 'potluck', title: 'Potluck', is_cancelled: false, host_id: HOST, space_id: null, host_space_id: null },
  ]
  db.cohosts = []
  db.spaces.clear()
  db.seats.clear()
  studio({ events: 'moderator' })
  db.seats.set(STUDIO + '/' + EDITOR, { role: 'editor', status: 'active' })
  db.seats.set(STUDIO + '/' + MODERATOR, { role: 'moderator', status: 'active' })
})

const SCAN = '<a href="/scan/door/open-studio"'

describe('Manage shows Scan tickets only when the door opens for the viewer', () => {
  it('the host sees it, as a plain link to the scanner', async () => {
    const html = await manage('open-studio')
    expect(html).toContain(SCAN)
    expect(html).toContain('Scan tickets')
    expect(html).toContain('Edit details')
  })

  it('the host of a personal event sees it', async () => {
    const html = await manage('potluck')
    expect(html).toContain('<a href="/scan/door/potluck"')
  })

  it('Space staff who hold Events see it: a moderator, and the owner', async () => {
    db.me = MODERATOR
    expect(await manage('open-studio')).toContain(SCAN)
    db.me = OWNER
    expect(await manage('open-studio')).toContain(SCAN)
  })

  it('an editor who manages the event but does not hold Events gets Manage without the button', async () => {
    db.me = EDITOR
    const html = await manage('open-studio')
    expect(html).not.toContain('Scan tickets')
    expect(html).not.toContain('/scan/door/')
    expect(html).toContain('Edit details')
  })

  it('the same editor sees it once the Space sets Events back to editor', async () => {
    studio({ events: 'editor' })
    db.me = EDITOR
    expect(await manage('open-studio')).toContain(SCAN)
  })

  it('it goes when the seat is suspended, when Events is switched off, and when the Space is suspended', async () => {
    db.me = MODERATOR
    db.seats.set(STUDIO + '/' + MODERATOR, { role: 'moderator', status: 'suspended' })
    expect(await manage('open-studio')).not.toContain('Scan tickets')
    db.seats.set(STUDIO + '/' + MODERATOR, { role: 'moderator', status: 'active' })
    studio({ events: 'moderator' }, { entitlements: { events: false } })
    expect(await manage('open-studio')).not.toContain('Scan tickets')
    db.me = OWNER
    expect(await manage('open-studio')).not.toContain('Scan tickets')
    studio({ events: 'moderator' }, { status: 'suspended' })
    expect(await manage('open-studio')).not.toContain('Scan tickets')
  })

  it('a viewer with no profile on this request gets no button', async () => {
    db.me = null
    expect(await manage('open-studio')).not.toContain('Scan tickets')
  })

  it('someone who cannot manage gets a 404, and so does an unknown event', async () => {
    db.manages = false
    await expect(manage('open-studio')).rejects.toThrow('NEXT_NOT_FOUND')
    db.manages = true
    await expect(manage('no-such-event')).rejects.toThrow('NEXT_NOT_FOUND')
  })
})
