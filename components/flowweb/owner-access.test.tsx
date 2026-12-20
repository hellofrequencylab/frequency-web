import { beforeEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { AutomationBody } from '@/app/(main)/spaces/[slug]/settings/automation/automation-body'

const f = vi.hoisted(() => ({
  caller: vi.fn(), acting: vi.fn(), access: vi.fn(), space: vi.fn(), allowed: vi.fn(), caps: vi.fn(),
}))
vi.mock('@/lib/impersonation', () => ({ readImpersonation: f.acting }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: f.caller, isPlatformStaff: async () => false }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: f.space }))
vi.mock('@/lib/spaces/entitlements', () => ({ resolveSpaceManageAccess: f.access, getSpaceCapabilities: f.caps }))
vi.mock('@/lib/spaces/automation-access', () => ({
  spaceAutomationAllowed: f.allowed, resolveAutomationWall: async () => 'business', automationWallSentence: () => 'Locked',
}))
vi.mock('@/lib/flowweb/app-actions', () => ({ manageOwnerFlow: vi.fn() }))
vi.mock('@/lib/spaces/automation', () => ({ listSpaceSequences: async () => [] }))
vi.mock('@/lib/spaces/audiences', () => ({ listAudienceTags: async () => [] }))
vi.mock('@/lib/spaces/segments', () => ({ listSpaceSegments: async () => [] }))
vi.mock('@/lib/spaces/drip-held', () => ({ listHeldDripEmails: async () => [] }))
vi.mock('@/components/spaces/staff-preview-banner', () => ({ StaffPreviewBanner: () => null }))
vi.mock('@/components/spaces/feature-locked-notice', () => ({ FeatureLockedNotice: () => 'Locked' }))
vi.mock('@/components/spaces/automation/sequences-panel', () => ({ SequencesPanel: () => null }))
vi.mock('@/components/spaces/automation/templates-panel', () => ({ TemplatesPanel: () => null }))
vi.mock('@/components/spaces/automation/deal-enroll-queue', () => ({ DealEnrollQueue: () => null }))
vi.mock('@/components/spaces/automation/held-drip-emails', () => ({ HeldDripEmails: () => null }))
vi.mock('@/components/spaces/automation/platform-flows', () => ({ PlatformFlows: () => null }))
vi.mock('@/components/spaces/automation/funnel-scorecard', () => ({ FunnelScorecard: () => null }))

const studio = { slug: 'studio', id: 'abc', ownerProfileId: 'owner', status: 'active', timeZone: 'UTC' }
const html = async () => renderToStaticMarkup(await AutomationBody({ slug: 'studio' }))
beforeEach(() => {
  vi.resetAllMocks()
  f.acting.mockResolvedValue(null)
  f.caller.mockResolvedValue({ id: 'owner' })
  f.access.mockResolvedValue({ canManage: true, staffViewing: false })
  f.space.mockResolvedValue(studio)
  f.allowed.mockResolvedValue(true)
  f.caps.mockResolvedValue({ canEditProfile: true })
})
it('shows the owner eight previews, with no automatic activation', async () => {
  const page = await html()
  expect(page).toContain('FlowWeb')
  expect(page).toContain('AI connections')
  expect(page).toContain('Source · Space tasks and email campaigns')
  expect(page.match(/<option /g)).toHaveLength(8)
  expect(page).toContain('Preview flow')
  expect(page).not.toContain('Schedule this flow')
  expect(page).toContain('Start from a template')
})
it('does not render the panel for guests, editors, or a staff preview', async () => {
  f.caller.mockResolvedValueOnce(null)
  f.access.mockResolvedValueOnce({ canManage: false, staffViewing: false })
  expect(await html()).toBe('')
  f.caller.mockResolvedValueOnce({ id: 'editor' })
  expect(await html()).not.toContain('FlowWeb')
  f.access.mockResolvedValueOnce({ canManage: false, staffViewing: true })
  expect(await html()).not.toContain('FlowWeb')
})
it('respects plan, permission and Space status changes on render', async () => {
  f.allowed.mockResolvedValueOnce(false)
  expect(await html()).toContain('Locked')
  f.caps.mockResolvedValueOnce({ canEditProfile: false })
  expect(await html()).not.toContain('FlowWeb')
  f.space.mockResolvedValueOnce({ ...studio, status: 'archived' })
  expect(await html()).not.toContain('FlowWeb')
})
it('keeps ordinary automation alongside one-time previews', async () => {
  const page = await html()
  expect(page).not.toContain('Your schedules')
  expect(page).toContain('Preview flow')
  expect(page).toContain('Drip sequences')
  expect(page).not.toContain('Pause all flows')
})

it('keeps private reviews hidden while a staff member acts as the actual owner', async () => {
  f.acting.mockResolvedValue({ actorId: 'staff' })
  const page = await html()
  expect(page).not.toContain('FlowWeb')
  expect(page).toContain('Drip sequences')
})

it('hides private reviews if the acting-session check is unavailable', async () => {
  f.acting.mockRejectedValueOnce(new Error('unavailable'))
  const page = await html()
  expect(page).not.toContain('FlowWeb')
  expect(page).toContain('Drip sequences')
})
