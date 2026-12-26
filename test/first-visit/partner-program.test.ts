import { expect, it, vi } from 'vitest'
import { decide, type PartnerRow } from '@/lib/hunts/authz'
import { latestConsent } from '@/lib/hunts/consent'
import { publishVenueBlocks } from '@/lib/hunts/partners'
import { parseTrailDraft, publishChecklist } from '@/lib/hunts/draft'
import { kitView } from '@/lib/programs/kit'
import { publishedQuestions } from '@/lib/concierge/published-questions'
import { intakeRelayInquiry } from '@/lib/comms/relay-inquiry'
import { chapterSiteRecord } from '@/lib/collective/chapter-settings'
import type { Space } from '@/lib/spaces/types'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }))
vi.mock('@/lib/spaces/store', () => ({ getPublicSpaceBySlugOrThrow: vi.fn() }))
vi.mock('@/lib/spaces/membership', () => ({ readSpaceMembershipFresh: vi.fn() }))
vi.mock('@/lib/collective/network-tools-store', () => ({ readToolsSpace: vi.fn() }))

it('withdraws one Trail venue independently of chapter choices, program material, support and marketing consent', async () => {
  const north = '00000000-0000-4000-8000-000000000301'
  const south = '00000000-0000-4000-8000-000000000302'
  const now = '2027-03-15T19:00:00Z'
  const ids = [north, south]
  const hunt = { id:'trail', ownerSpaceId:null, ownerProfileId:'host', visibility:'public' as const }
  const partners: PartnerRow[] = ids.map(spaceId => ({ huntId:hunt.id, spaceId, status:'accepted',
    permittedRoles:['operator'], effectiveAt:'2027-03-01T00:00:00Z', revokedAt:null }))
  const verify = (spaceId:string) => decide('verify_claim', { hunt, partners, grants:[], now,
    actor:{ profileId:'operator', staffSpaceIds:ids }, ctx:{ venueSpaceId:spaceId } }).allow
  const blocked = () => publishVenueBlocks({ huntId:hunt.id, ownerSpaceId:null, venueSpaceIds:ids, partners, now })
  const trail = parseTrailDraft({ title:'Sample trail', routeTestedAtRevision:2, permissionConfirmed:true,
    stops:[0,1,2].map(n => ({ place:'Studio '+n, clue:'Find the sign '+n, placementReady:true, staffConfirmed:n>0 })),
    venues:ids.map((venueSpaceId,i) => ({stop:i+1,venueSpaceId})) })
  expect(publishChecklist(trail,2,{ venue:false }).ok).toBe(true)
  expect(blocked()).toEqual([])
  expect(ids.map(verify)).toEqual([true,true])
  const parent = { id:'parent', ownerProfileId:'owner', plan:'network', status:'active', type:'business',
    parentId:null, brandAccent:'#11AA33', preferences:{ siteFooter:{ blurb:'Sample' } } } as Space
  const chapter = { ...parent, id:north, parentId:parent.id, plan:'free', brandAccent:'#223344',
    preferences:{ siteFooter:{ blurb:'Local' }, profileLayout:{ rows:[{ id:'r', columns:1, cells:[['faq','contactForm']] }] } } } as Space
  const program = () => kitView('Sample Studio', [
    { slot:'promise', status:'ready', body:'Walk together.', image_url:null, link_url:null },
  ]).flatMap(g=>g.slots).find(s=>s.key==='promise')?.status
  expect(program()).toBe('ready')
  vi.stubEnv('CONCIERGE_SPACE_IDS',north)
  try {
    const answers = [{ question:'Which entrance?', answer:'Courtyard' }]
    expect(publishedQuestions(chapter,answers)).toEqual(answers)
    expect(publishedQuestions({ ...chapter,id:south },answers)).toBeUndefined()
    rpc.mockResolvedValue({ data:'thread', error:null })
    expect(await intakeRelayInquiry({ spaceId:north, contactId:'local', source:'concierge',
      inquiryId:'request', email:'local@example.test', question:'Is equipment included?' })).toBe('thread')
    expect(rpc).toHaveBeenCalledWith('intake_relay_inquiry',expect.objectContaining({p_space_id:north,p_source:'concierge'}))
  } finally { vi.unstubAllEnvs() }
  const consents = ids.map(spaceId=>({spaceId,event:'grant' as const,occurredAt:'2027-03-01T00:00:00Z'}))
  const changes = [...consents,{spaceId:north,event:'withdraw' as const,occurredAt:now}]
  expect(ids.map(id=>latestConsent(changes,id))).toEqual(['withdrawn','opted_in'])
  partners[0] = { ...partners[0],status:'withdrawn',revokedAt:now }
  expect(blocked()).toEqual([north])
  expect(ids.map(verify)).toEqual([false,true])
  expect(chapterSiteRecord(chapter,{...parent,brandAccent:'#FFEEDD'})).toContain('This location sets its accent, footer.')
  expect(program()).toBe('ready')
})
