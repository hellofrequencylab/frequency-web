import { describe, expect, it } from 'vitest'
import { catalogItem } from '@/lib/billing/pricing-keys'
import { COLLECTIVE_PARTNER_CAP } from '@/lib/pricing/pricing-grid'
import { partnerSpaces, startPlan, importPlan, exportPlan, quote, measures, isPlan, presets, shift, shareRange, shareTotal, findFit, limits, amountText, businessPrice, businessTop, collectivePrice, OldPlanError } from './plan-preview'

describe('V4 estimates',()=>{
  it('sells the nine counted limits, and takes its prices from the catalog',()=>{
    expect(measures.map(m=>m.key)).toEqual(['codes','redirects','contacts','circles','funnels','journeys','cohorts','rewards','notices'])
    expect(businessPrice*100).toBe(catalogItem('business_base').month.listCents)
    expect(collectivePrice*100).toBe(catalogItem('collective_base').month.listCents)
    expect([businessPrice,businessTop,collectivePrice]).toEqual([49,99,149])
    expect(partnerSpaces).toBe(COLLECTIVE_PARTNER_CAP)
  })
  it('starts Business at its standard and shows what Collective really includes',()=>{
    const base=quote({...startPlan(),price:49})
    expect(base).toMatchObject({title:'Business',collective:false})
    expect(base.capacity).toEqual({codes:25,redirects:1,contacts:5000,circles:5,funnels:5,journeys:10,cohorts:1,rewards:1,notices:100})
    expect(quote(startPlan()).capacity).toEqual({codes:62,redirects:13,contacts:15000,circles:7,funnels:25,journeys:35,cohorts:10,rewards:5,notices:800})
    const c=quote({...startPlan(),price:149,annual:true,selected:['maps','chart']})
    expect(c).toMatchObject({title:'Collective',collective:true,monthly:164,invoice:1640,base:149})
    expect(c.capacity).toEqual({codes:100,redirects:25,contacts:25000,circles:10,funnels:Infinity,journeys:Infinity,cohorts:20,rewards:10,notices:1500})
    expect([c.capacity.journeys,c.capacity.contacts].map(amountText)).toEqual(['Unlimited','25,000'])
  })
  it('has no price between Business and Collective, and none above',()=>{
    for(const price of [48,100,120,148,150,175])expect(isPlan({...startPlan(),price}),String(price)).toBe(false)
    for(const price of [49,99,149])expect(isPlan({...startPlan(),price}),String(price)).toBe(true)
    expect(quote({...startPlan(),selected:['maps','chart']})).toMatchObject({collective:false,monthly:114,referralCents:1980})
  })
  it('gives Collective the same limits whatever the mix was',()=>{
    const flat=limits({...startPlan(),price:149})
    for(const parts of Object.values(presets))expect(limits({...startPlan(),price:149,parts})).toEqual(flat)
  })
  it('uses separate standalone limits and excludes optional expansions from partner shares',()=>{
    const solo=quote({...startPlan(),mode:'solo',standalone:['qr','book','events'],selected:['chart']})
    expect(solo).toMatchObject({title:'Standalone',monthly:52,invoice:52,referralCents:860,collective:false})
    expect(solo.capacity).toEqual({codes:25,rooms:5,stations:5})
  })
  it('accepts saved plans without trusting client totals or carrying unknown fields',()=>{
    const s=startPlan()
    expect(importPlan(exportPlan(s))).toEqual(s)
    const f={format:'freq-plan-v4',plan:{...s,free:true},bill:-2}
    expect(importPlan(JSON.stringify(f))).toEqual(s)
    for(const changed of [{price:48},{price:80.3},{price:120},{held:[6]},{held:[1,1]},{held:[0,1,2,3,4]},{parts:[600]},{parts:[300,60,60,60,60,60]},{selected:['maps','maps']},{standalone:['guide']},{annual:'false'}]){
      expect(()=>importPlan(JSON.stringify({...f,plan:{...s,...changed}}))).toThrow()
    }
    expect(()=>importPlan(' '.repeat(35000))).toThrow()
  })
  it('refuses a plan saved in the older format and says why',()=>{
    const old={format:'freq-plan-v3',plan:{...startPlan(),parts:[125,125,125,125,125,125,125,125]}}
    expect(()=>importPlan(JSON.stringify(old))).toThrow(OldPlanError)
    expect(()=>importPlan(JSON.stringify(old))).toThrow(/earlier prices and limits/)
  })
  it('shares exactly across every preset and whole-dollar point, and keeps locks',()=>{
    for(const parts of Object.values(presets)){
      let old=limits({...startPlan(),price:49,parts})
      for(let price=49;price<=99;price++){
        const s={...startPlan(),price,parts,held:[2,5]}
        const result=limits(s)
        for(const k in old) if(old[k]>result[k]) throw Error(k+' decreased')
        old=result
        const next=shift(s,1,(price*789)%1300)
        if(!isPlan(next)||next.parts[2]!==s.parts[2]||next.parts[5]!==s.parts[5])throw Error('Allocation failed')
      }
    }
  })
  it('caps a group at a third of the extra, and leaves the rest somewhere to go',()=>{
    const s=startPlan()
    expect(shift(s,0,999).parts).toEqual([200,80,80,80,80,80])
    expect(shift({...s,parts:[200,200,200,0,0,0]},0,0).parts).toEqual([0,200,200,67,67,66])
    const locked={...s,parts:[0,0,100,100,200,200],held:[0,1,2,3]}
    expect(shareRange(locked,4)).toEqual({min:200,max:200})
    expect(shift(locked,4,0)).toEqual(locked)
    for(const plan of [{...s,price:49},{...s,price:149},{...s,mode:'solo' as const}])expect(shift(plan,0,200)).toBe(plan)
    expect(shift(s,0,999).parts.reduce((a,b)=>a+b,0)).toBe(shareTotal)
  })
  it('finds the lowest budget that covers a need, and respects locks',()=>{
    const contacts=[{key:'contacts',amount:12000}]
    expect(findFit(startPlan(),contacts,false,false)?.price).toBe(84)
    expect(findFit(startPlan(),contacts,false,true)?.price).toBe(67)
    expect(findFit({...startPlan(),held:[1]},contacts,false,true)?.price).toBe(84)
    const many=findFit(startPlan(),[...contacts,{key:'codes',amount:60},{key:'journeys',amount:40}],false,true)!
    expect(isPlan(many)&&many.price<=99).toBe(true)
    expect(limits(many)).toMatchObject({contacts:expect.any(Number)})
    expect(limits(many).contacts).toBeGreaterThanOrEqual(12000)
    expect(limits(many).codes).toBeGreaterThanOrEqual(60)
    expect(limits(many).journeys).toBeGreaterThanOrEqual(40)
  })
  it('answers Collective when only Collective covers the need, and nothing when no plan does',()=>{
    expect(findFit(startPlan(),[{key:'journeys',amount:100}],false,true)?.price).toBe(149)
    expect(findFit({...startPlan(),held:[0]},[{key:'funnels',amount:4000}],false,false)?.price).toBe(149)
    expect(findFit(startPlan(),[{key:'contacts',amount:10}],true,true)?.price).toBe(149)
    expect(findFit(startPlan(),[],true,false)?.price).toBe(149)
    expect(findFit(startPlan(),[{key:'contacts',amount:30000}],false,true)).toBeNull()
    expect(findFit(startPlan(),[],false,false)).toBeNull()
  })
})
