import { beforeEach, expect, it, vi } from 'vitest'
import { businessHours } from './collective-week'
import { practiceRequest } from './collective-week-server'

const h=vi.hoisted(()=>({
  profile:'10000000-1111-4222-8333-444444444444', manager:false, signed:true,
  prefs:{} as Record<string,unknown>, write:vi.fn(async()=>true), query:vi.fn(),
}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/auth',()=>({getCallerProfile:()=>h.signed?{id:h.profile}:null}))
vi.mock('@/lib/spaces/entitlements',()=>({getSpaceCapabilities:()=>({canManageMembers:h.manager,canEditProfile:h.manager})}))
vi.mock('@/lib/spaces/store',()=>({
  getVisibleSpaceBySlug:()=>({id:'site',slug:'shearkarma',preferences:h.prefs}),patchSpacePreferences:h.write,
}))
vi.mock('@/lib/spaces/website',()=>({readWebsitePublished:()=>true}))
vi.mock('@/lib/spaces/booking',()=>({readCalendarBlocks:vi.fn()}))
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({from:h.query})}))
vi.mock('./editor/state',()=>({publishedWebsiteSnapshot:()=>({pages:[{slug:'practitioners',doc:{
  content:[{type:'RolePeople',props:{id:'hc-practitioners-1',items:[{name:'One',photo:'/one.jpg'},{name:'Two'}]}}],
}}]})}))
vi.mock('./shear-collective',()=>({isShearCollectiveSite:()=>true}))
vi.mock('./room-reservations',()=>({runRoomRequest:()=>({data:{rooms:[]}})}))

beforeEach(()=>{h.prefs={};h.manager=false;h.signed=true;h.write.mockClear();h.query.mockReset()})
it('gives staff all published listings without creating fake accounts',async()=>{
  h.manager=true
  const r=await practiceRequest({op:'editors'})
  expect(r).toMatchObject({editors:{manager:true,practices:[
    {name:'One',photo:'/one.jpg',hours:businessHours(),linked:false},{name:'Two',hours:businessHours(),linked:false},
  ]}})
  expect(h.write).not.toHaveBeenCalled()
})
it('does not accept anonymous changes, self-claims, or arbitrary listing IDs',async()=>{
  h.signed=false
  expect(await practiceRequest({op:'week',key:'one',hours:businessHours()})).toHaveProperty('error')
  h.signed=true
  expect(await practiceRequest({op:'link',key:'one',handle:'mine',previous:null})).toHaveProperty('error')
  h.manager=true
  expect(await practiceRequest({op:'week',key:'missing',hours:businessHours()})).toHaveProperty('error')
  expect(h.write).not.toHaveBeenCalled()
})
it('confines personal updates to the verified account and rejects changes beyond business hours',async()=>{
  h.prefs.practiceProfile_one=h.profile
  const req={op:'week',key:'one',hours:businessHours()}
  expect(await practiceRequest({...req,key:'two'})).toHaveProperty('error')
  expect(await practiceRequest({...req,hours:Array(7).fill([0,1440])})).toHaveProperty('error')
  expect(await practiceRequest(req)).toEqual({saved:true})
  expect(h.write).toHaveBeenCalledExactlyOnceWith('site',{practiceWeek_one:businessHours()})
})
it('never lets a manager opt another person into calendar reads',async()=>{
  h.manager=true
  h.prefs.practiceProfile_one='20000000-1111-4222-8333-444444444444'
  expect(await practiceRequest({op:'week',key:'one',hours:businessHours(),sync:true})).toHaveProperty('error')
  expect(h.write).not.toHaveBeenCalled()
})
