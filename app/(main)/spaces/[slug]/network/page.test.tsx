import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
const mocks=vi.hoisted(()=>({caller:vi.fn(),parent:vi.fn(),members:vi.fn(),events:vi.fn(),hero:vi.fn(),tools:vi.fn()}))
vi.mock('@/lib/layout/index-hero',()=>({resolveIndexHero:mocks.hero}))
vi.mock('@/lib/auth',()=>({getCallerProfile:mocks.caller}))
vi.mock('@/lib/spaces/store',()=>({getVisibleSpaceBySlug:mocks.parent}))
vi.mock('@/lib/spaces/profile-metadata',()=>({spaceProfileMetadata:vi.fn()}))
vi.mock('@/lib/collective/network-store',()=>({listPublicCollectiveMembers:mocks.members,loadCollectiveNetworkWindow:mocks.events,loadChapterCardExtras:async()=>new Map(),viewerGoingEventIds:async()=>new Set()}))
vi.mock('@/lib/collective/network-tools-store',()=>({networkToolsAccess:mocks.tools}))
vi.mock('./actions',()=>({loadCollectiveNetworkMonth:vi.fn()}))
vi.mock('next/navigation',()=>({notFound:()=>{throw new Error('NOT_FOUND')}}))
vi.mock('@/components/templates',()=>({IndexTemplate:({children,action,heroOverlay}:{children:ReactNode;action?:ReactNode;heroOverlay?:boolean})=><main data-hero={heroOverlay}>{action}{children}</main>}))
vi.mock('@/components/events/event-calendar',()=>({EventCalendar:()=> <div>Calendar</div>}))
vi.mock('@/components/spaces/brand-anchor',()=>({BrandAnchor:()=> null}))
const {default:Page}=await import('./page')
const parent={id:'parent',slug:'network',name:'Parent',status:'active',plan:'collective',networkConnected:true,ownerProfileId:'owner',timeZone:'America/Los_Angeles'}
beforeEach(()=>{vi.clearAllMocks();mocks.hero.mockResolvedValue({heroOverlay:true});mocks.caller.mockResolvedValue(null);mocks.parent.mockResolvedValue(parent);mocks.members.mockResolvedValue([{id:'child',slug:'child',name:'Public child',logoUrl:null}]);mocks.events.mockResolvedValue([])})
it('renders the public directory/calendar for a visitor without owner controls',async()=>{
  const markup=renderToStaticMarkup(await Page({params:Promise.resolve({slug:'network'})}))
  expect(markup).toContain('/spaces/child')
  expect(markup).toContain('Shared calendar')
  expect(markup).toContain('data-hero="true"')
  expect(mocks.hero).toHaveBeenCalledWith('/spaces/network/network')
  expect(markup).not.toContain('Manage member Spaces')
  expect(mocks.parent).toHaveBeenCalledWith('network',null)
})
it('links owners to separate management without broadening the public member projection',async()=>{
  mocks.caller.mockResolvedValue({id:'owner'})
  const markup=renderToStaticMarkup(await Page({params:Promise.resolve({slug:'network'})}))
  expect(markup).toContain('/spaces/network/settings/billing')
  expect(markup).toContain('Manage member Spaces')
  expect(mocks.members).toHaveBeenCalledWith(parent)
})
it('does not read either public feed when the parent is invisible or no longer Collective',async()=>{
  for(const value of [null,{...parent,plan:'business'}]){
    mocks.parent.mockResolvedValue(value)
    await expect(Page({params:Promise.resolve({slug:'network'})})).rejects.toThrow('NOT_FOUND')
  }
  expect(mocks.members).not.toHaveBeenCalled()
  expect(mocks.events).not.toHaveBeenCalled()
})
it('sends a Network owner or central admin to the Locations area, and nobody else (SCAN-983, ADR-2041)',async()=>{
  mocks.parent.mockResolvedValue({...parent,plan:'network'})
  mocks.caller.mockResolvedValue({id:'central'})
  mocks.tools.mockResolvedValue({parent:{id:'parent'},isOwner:false})
  let markup=renderToStaticMarkup(await Page({params:Promise.resolve({slug:'network'})}))
  expect(markup).toContain('/spaces/network/settings/chapters')
  expect(markup).toContain('Manage locations')
  expect(mocks.tools).toHaveBeenCalledWith('parent','central')
  mocks.caller.mockResolvedValue({id:'leader'})
  mocks.tools.mockResolvedValue(null)
  markup=renderToStaticMarkup(await Page({params:Promise.resolve({slug:'network'})}))
  expect(markup).not.toContain('Manage locations')
})
it('never asks the Network tools about a Collective',async()=>{
  mocks.caller.mockResolvedValue({id:'owner'})
  await Page({params:Promise.resolve({slug:'network'})})
  expect(mocks.tools).not.toHaveBeenCalled()
})
afterEach(()=>{vi.useRealTimers()})
it('shows the next event in the last days of a month, and keeps it off this month\'s grid (LIVE-4746)',async()=>{
  vi.useFakeTimers({now:new Date('2026-12-22T20:00:00Z'),toFake:['Date']})
  const event={slug:'tasting',title:'Coffee tasting morning',dayKey:'2027-01-05',layer:'events',sourceLabel:'Public child',eventId:'e'}
  // Holds the page to the real loader's rule: at most 62 days a read (lib/events/store.ts).
  mocks.events.mockImplementation(async(_parent:unknown,_name:string,from:string,to:string)=>{
    const span=(Date.parse(to)-Date.parse(from))/86400000
    if(!(span>0&&span<=62)) throw new Error('Invalid calendar window')
    return event.dayKey>=from&&event.dayKey<to?[event]:[]
  })
  const markup=renderToStaticMarkup(await Page({params:Promise.resolve({slug:'network'})}))
  const reads=mocks.events.mock.calls.map(call=>call.slice(2))
  expect(reads).toHaveLength(2)
  expect(reads[1]).toEqual([reads[0][1],'2027-02-20'])
  expect(markup).toContain('Next: Jan 5, Coffee tasting morning')
  expect(markup).not.toContain('this month')
  expect(markup).not.toContain('Nothing in the next')
})
