import { beforeEach, expect, it, vi } from 'vitest'
import { businessHours } from './collective-week'
import { practiceRequest } from './collective-week-server'

const h=vi.hoisted(()=>({
  profile:'10000000-1111-4222-8333-444444444444', manager:false, signed:true, send:vi.fn(async()=>({ok:true})),
  prefs:{} as Record<string,unknown>, write:vi.fn(async()=>true), query:vi.fn(),
}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/auth',()=>({getCallerProfile:()=>h.signed?{id:h.profile}:null}))
vi.mock('@/lib/spaces/entitlements',()=>({getSpaceCapabilities:()=>({canManageMembers:h.manager,canEditProfile:h.manager})}))
vi.mock('@/lib/spaces/store',()=>({
  getVisibleSpaceBySlug:()=>({id:'site',slug:'shearkarma',preferences:h.prefs}),patchSpacePreferences:h.write,
}))
vi.mock('@/lib/spaces/website',()=>({readWebsitePublished:()=>true}))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions',()=>({submitContactForm:h.send}))
vi.mock('@/lib/spaces/booking',()=>({readCalendarBlocks:vi.fn(),readPublicBookingSetup:()=>({services:[]})}))
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({from:h.query})}))
vi.mock('./editor/state',()=>({publishedWebsiteSnapshot:()=>({pages:[{slug:'practitioners',doc:{
  content:[{type:'RolePeople',props:{id:'hc-practitioners-1',items:[{name:'One',photo:'/one.jpg'},{name:'Two'}]}}],
}}]})}))
vi.mock('./shear-collective',()=>({isShearCollectiveSite:()=>true}))
vi.mock('./room-reservations',()=>({runRoomRequest:()=>({data:{rooms:[{name:'Multi-use room',mode:'review',times:[540,570]},{name:'Counseling office',mode:'closed',times:[540]}]}})}))

beforeEach(()=>{h.prefs={};h.manager=false;h.signed=true;h.write.mockClear();h.query.mockReset();h.send.mockClear()})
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

it('offers the compatible backup, rejects stale assignments, and sends only on request',async()=>{
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-12-20T12:00:00Z'))
    h.signed=false
    const slot={day:'2026-12-21',kind:0,minutes:60}
    const day=await practiceRequest({...slot,op:'day'})
    expect(day).toMatchObject({visit:{cents:null,starts:{540:[
      {key:'one',room:'Multi-use room',alternate:true},{key:'two',room:'Multi-use room',alternate:true},
    ]}}})
    const request={...slot,op:'request',key:'one',name:'Guest',email:'guest@example.org',company:'',room:'Multi-use room',minute:540}
    expect(await practiceRequest({...request,room:'Counseling office'})).toHaveProperty('error')
    expect(await practiceRequest({...request,minute:600})).toHaveProperty('error')
    expect(await practiceRequest({...request,minutes:40})).toHaveProperty('error')
    expect(h.send).not.toHaveBeenCalled()
    expect(await practiceRequest(request)).toEqual({sent:true})
    expect(h.send).toHaveBeenCalledTimes(1)
    expect(h.write).not.toHaveBeenCalled()
  } finally {vi.useRealTimers()}
})
it('only managers can assign distinct bookable rooms',async()=>{
  const req={op:'rules',key:'one',rules:[['Multi-use room'],[],[],[]]}
  expect(await practiceRequest(req)).toHaveProperty('error')
  h.manager=true
  expect(await practiceRequest({...req,rules:[['Counseling office'],[],[],[]]})).toHaveProperty('error')
  expect(await practiceRequest(req)).toEqual({saved:true})
  expect(h.write).toHaveBeenCalledExactlyOnceWith('site',{practiceRooms_one:req.rules})
})
it('hides only the practitioner whose diary cannot be read',async()=>{
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-12-20T12:00:00Z'))
    h.signed=false
    // A linked person's busy-time read fails (h.query has no implementation).
    h.prefs.practiceProfile_one='20000000-1111-4222-8333-444444444444'
    const day=await practiceRequest({op:'day',day:'2026-12-21',kind:0,minutes:60})
    expect(day).toMatchObject({visit:{starts:{540:[{key:'two',room:'Multi-use room'}]}}})
    expect(JSON.stringify(day)).not.toContain('"key":"one"')
  } finally {vi.useRealTimers()}
})
