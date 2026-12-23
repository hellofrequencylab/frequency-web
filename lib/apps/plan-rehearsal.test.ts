import { describe,expect,it } from 'vitest'
import { startPlan, exportPlan, measures, presets, quote, type Plan } from './plan-preview'
import { emptyRehearsal, rehearse, project, type Rehearsal } from './plan-rehearsal'

const apply=(plan:Plan, s=emptyRehearsal())=>rehearse(s,{type:'apply',revision:s.revision,file:exportPlan(plan)}).state
const action=(s:Rehearsal,type:'use'|'release'|'fill',key:string)=>rehearse(s,{type,key,revision:s.revision})
const change=(s:Rehearsal,type:'next'|'reset'|'cancel'|'resume')=>rehearse(s,{type,revision:s.revision}).state

describe('Sample Studio plan rehearsal',()=>{
  it('derives totals from selections and ignores forged prices and limits',()=>{
    const plan={...startPlan(),annual:true}
    const file=JSON.stringify({...JSON.parse(exportPlan(plan)),bill:0,monthlyList:1,capacity:{codes:99999}})
    const result=rehearse(emptyRehearsal(),{type:'apply',file,revision:0})
    expect(project(result.state)).toMatchObject({title:'Business',total:990,interval:12,limits:{codes:62},renewAt:13})
    expect(result.state.plan).toEqual(plan)
  })
  it('checks each budget with each preset and both renewal choices',()=>{
    let n=0
    for(const annual of [false,true])for(const parts of Object.values(presets))for(const price of [...Array.from({length:51},(_,i)=>49+i),149]){
      const plan={...startPlan(),annual,parts,price}
      const result=project(apply(plan))!
      if(result.title!==(price===149?'Collective':'Business')||result.total!==price*(annual?10:1)||Object.keys(result.limits).length!==9)throw Error('Invalid plan '+price)
      n++
    }
    expect(n).toBe(520)
  })
  it.each(measures)('checks below, at and above $key across a monthly reset',({key,label})=>{
    const s=apply(startPlan())
    const max=project(s)!.limits[key]
    const full=action(s,'fill',key).state
    const below=action(full,'release',key).state
    expect(below.used[key]).toBe(max-1)
    const last=action(below,'use',key).state
    expect(last.used[key]).toBe(max)
    expect(action(last,'use',key)).toEqual({state:last,issue:'limit'})
    expect(change(last,'next').used[key]??0).toBe(label.includes('/ month')?0:max)
  })
  it('protects existing allocations and counters across mix changes, downgrade and standalone',()=>{
    let s=apply({...startPlan(),price:149})
    s=action(action(s,'fill','codes').state,'fill','notices').state
    const used=s.used
    s=apply({...startPlan(),price:49},s)
    expect(action(s,'use','codes').issue).toBe('limit')
    s=apply({...startPlan(),mode:'solo'},s)
    expect(action(s,'use','notices').issue).toBe('invalid')
    s=apply({...startPlan(),price:149,parts:presets.Studio},s)
    expect(s.used).toEqual(used)
    expect(action(s,'use','codes').issue).toBe('limit')
  })
  it('lets an unlimited allowance be used, and has nothing to fill',()=>{
    const s=apply({...startPlan(),price:149})
    expect(action(s,'fill','journeys')).toEqual({state:s,issue:'invalid'})
    expect(action(s,'use','journeys').state.used.journeys).toBe(1)
  })
  it('retains the cancellation month on a mix change and allows resuming',()=>{
    let s=change(change(apply({...startPlan(),annual:true}),'next'),'cancel')
    s=apply({...startPlan(),annual:true,parts:presets.Agency},s)
    expect(s.endsAt).toBe(13)
    expect(change(s,'resume').endsAt).toBeNull()
    while(s.month<12)s=change(s,'next')
    expect(project(s)?.expired).toBe(false)
    s=change(s,'next')
    expect(project(s)?.expired).toBe(true)
    expect(action(s,'use','codes').issue).toBe('expired')
    expect(change(s,'reset').plan).toBeNull()
  })
  it('fails closed on stale writes, unknown meters or mangled files',()=>{
    const s=apply(startPlan())
    const first=action(s,'use','codes').state
    expect(rehearse(first,{type:'use',key:'codes',revision:s.revision})).toEqual({state:first,issue:'changed'})
    for(const key of ['__proto__','constructor','x'])expect(action(first,'use',key).issue).toBe('invalid')
    for(const file of ['{}','not a file','a'.repeat(33000)])expect(rehearse(first,{type:'apply',file,revision:first.revision})).toEqual({state:first,issue:'invalid'})
  })
  it('keeps optional items out of the Collective threshold',()=>{
    const plan={...startPlan(),price:99,selected:['chart','maps'] as Plan['selected'],annual:true}
    expect(project(apply(plan))).toMatchObject({title:'Business',total:1140})
    const solo={...plan,mode:'solo' as const,standalone:['qr','events','book'] as Plan['standalone']}
    expect(project(apply(solo))).toMatchObject({title:'Standalone',total:580,limits:{codes:25,stations:5,rooms:5}})
    expect(quote(solo).collective).toBe(false)
  })
})
