import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportPlan, startPlan } from './plan-preview'
import { tryPlan } from './local-plan-action'
import { sampleId, sampleOwner, sampleQrBudget, storeSamplePlan } from './sample-plan-store'
import { emptyRehearsal } from './plan-rehearsal'
import { createCodesWithinCap } from '@/lib/qr/code-quota'

const test = vi.hoisted(()=>({
  rows:[] as Record<string,unknown>[],rpc:vi.fn(),admin:vi.fn(),access:vi.fn(),
}))
vi.mock('./local-pricing',()=>({planPreview:true}))
vi.mock('@/lib/spaces/team-access',()=>({getCurrentTeamAccess:test.access}))
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:test.admin}))

const create=(...slugs:string[])=>createCodesWithinCap({
  spaceId:sampleId,ownerId:sampleOwner,cap:25,
  codes:slugs.map(slug=>({slug,title:'Sample code',target_url:'/apps'})),
})
const apply=async(price=99)=>{
  const previous=await tryPlan({type:'read'})
  return (await tryPlan({type:'apply',revision:previous!.state.revision,file:exportPlan({...startPlan(),price})}))!
}
describe('Sample Studio QR usage',()=>{
  beforeEach(()=>{
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','http://localhost:3000/__sample')
    storeSamplePlan(emptyRehearsal())
    test.rows=[]
    test.access.mockResolvedValue({actor:sampleOwner,space:{slug:'sample-studio'},isOwner:true})
    test.admin.mockReturnValue({rpc:test.rpc,from:(name:string)=>{
      if(name!=='qr_codes')throw Error(name)
      return {
        select:()=>({
          in:(key:string,values:string[])=>({data:test.rows.filter(r=>values.includes(String(r[key])))}),
          eq:(key:string,value:string)=>({data:test.rows.filter(r=>r[key]===value)}),
        }),
        insert:(rows:Record<string,unknown>[])=>({select:()=>{
          const data=rows.map((r,i)=>({...r,id:String(i+test.rows.length)}))
          test.rows.push(...data)
          return {data}
        }}),
      }
    }})
  })
  afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks()})
  it('uses saved codes, keeps a batch whole and handles a downgrade without deleting anything',async()=>{
    expect((await apply()).summary?.limits.codes).toBe(62)
    expect((await create('a','b','c','d')).status).toBe('created')
    expect((await create('a','b','c','d')).status).toBe('replayed')
    expect((await create('a','e')).status).toBe('slug_taken')
    const low=await apply(49)
    expect(low.state.used.codes).toBe(4)
    // Fill the 25 the base plan includes, so one more is refused.
    const full=await tryPlan({type:'fill',key:'codes',revision:low.state.revision})
    expect(full?.state.used.codes).toBe(25)
    expect((await create('more')).status).toBe('over_cap')
    expect(test.rows).toHaveLength(4)
    const after=await tryPlan({type:'release',key:'codes',revision:full!.state.revision})
    expect(after?.state.used.codes).toBe(24)
    // The four saved codes are real rows: releasing test usage can never take the count below them.
    let last=after!
    while(last.state.used.codes>4)last=(await tryPlan({type:'release',key:'codes',revision:last.state.revision}))!
    expect((await tryPlan({type:'release',key:'codes',revision:last.state.revision}))?.state.used.codes).toBe(4)
    expect((await tryPlan({type:'read'}))?.state.used.codes).toBe(4)
    expect((await apply()).state.used.codes).toBe(4)
    expect(test.rpc).not.toHaveBeenCalled()
  })
  it('counts simultaneous creates and manual reservations against the same limit',async()=>{
    let low=await apply(49)
    for(let n=0;n<23;n++)low=(await tryPlan({type:'use',key:'codes',revision:low.state.revision}))!
    expect(sampleQrBudget(sampleId,sampleOwner)?.available).toBe(2)
    expect((await Promise.all([create('a','b'),create('c')])).map(r=>r.status)).toEqual(['created','over_cap'])
    const result=await tryPlan({type:'read'})
    expect(result?.state.used.codes).toBe(25)
    expect(result?.savedCodes).toBe(2)
    expect(test.rows).toHaveLength(2)
    await tryPlan({type:'reset',revision:result!.state.revision})
    expect(sampleQrBudget(sampleId,sampleOwner)).toBeNull()
    expect((await apply()).state.used.codes).toBe(2)
  })
  it('never overrides the ordinary database writer for another Space, owner or environment',async()=>{
    await apply()
    expect(sampleQrBudget('other',sampleOwner)).toBeNull()
    expect(sampleQrBudget(sampleId,'other')).toBeNull()
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://not-local.invalid')
    test.rpc.mockResolvedValueOnce({data:{status:'created',ids:['ordinary']}})
    expect((await create('outside')).status).toBe('created')
    expect(test.rpc).toHaveBeenCalledWith('qr_codes_create_within_cap',expect.objectContaining({_cap:25}))
    expect(test.rows).toHaveLength(0)
    expect(await tryPlan({type:'read'})).toBeNull()
  })
})
