import { afterEach, beforeEach, describe,expect,it,vi } from 'vitest'
import { exportPlan,startPlan } from './plan-preview'
const access=vi.hoisted(()=>vi.fn())
const mode=vi.hoisted(()=>({planPreview:true}))
vi.mock('@/lib/spaces/team-access',()=>({getCurrentTeamAccess:access}))
vi.mock('@/lib/qr/code-quota',()=>({countSampleCodes:async()=>0}))
vi.mock('./local-pricing',()=>mode)
import { tryPlan } from './local-plan-action'

const owner={actor:'10000000-0000-4000-8000-000000000003',space:{slug:'sample-studio'},isOwner:true}
describe('Local-only owner checks',()=>{
  beforeEach(()=>{
    mode.planPreview=true
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','http://localhost:3000/__sample')
    access.mockReset().mockResolvedValue(owner)
  })
  afterEach(()=>vi.unstubAllEnvs())
  it('leaves any connected environment alone',async()=>{
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://other.example.test')
    expect(await tryPlan({type:'read'})).toBeNull()
    expect(access).not.toHaveBeenCalled()
  })
  it('blocks non-preview mode as well as a revoked user, wrong owner or Space',async()=>{
    mode.planPreview=false
    expect(await tryPlan({type:'read'})).toBeNull()
    mode.planPreview=true
    for(const value of [null,{...owner,isOwner:false},{...owner,actor:'different'},{...owner,space:{slug:'different'}}]){
      access.mockResolvedValueOnce(value)
      expect(await tryPlan({type:'read'})).toBeNull()
    }
  })
  it('counts concurrent retries once and rechecks a revoked owner on write',async()=>{
    const current=await tryPlan({type:'read'})
    const result=await tryPlan({type:'apply',revision:current!.state.revision,file:exportPlan(startPlan())})
    expect(result?.summary?.total).toBe(99)
    const write={type:'use',revision:result!.state.revision,key:'codes'} as const
    const both=await Promise.all([tryPlan(write),tryPlan(write)])
    expect(both.filter(r=>r?.issue==='changed')).toHaveLength(1)
    const snapshot=await tryPlan({type:'read'})
    expect(snapshot?.state.used.codes).toBe(1)
    access.mockResolvedValueOnce(null)
    expect(await tryPlan({...write,revision:snapshot!.state.revision})).toBeNull()
    expect((await tryPlan({type:'read'}))?.state.used.codes).toBe(1)
  })
})
