// V4 planning model (ADR-2037, owner rulings of 2026-12-22). This quote never grants, withdraws or bills an
// entitlement by itself. The server recomputes it for a settled plan mix (lib/pricing/allocation-plan.ts),
// which stays unsold while the plan_mix_enabled switch is off. Changing a number here changes what a
// purchase would grant.
//
// Business is a slider: more budget buys more of nine limits the server counts, and nothing else. Collective
// is a separate choice at one flat price, with its own enforced limits. There is no price between the two.
// Prices come from the plan catalog and limits from the one map the write gates read, so neither is typed here.
import { type ProductId } from './products'
import { catalogItem } from '@/lib/billing/pricing-keys'
import { FEBRUARY_METER_LIMITS } from '@/lib/pricing/meter-limits'

/** Where Business starts, in dollars a month. */
export const businessPrice = catalogItem('business_base').month.listCents / 100
/** Where the Business slider ends (owner ruling 2A, 2026-12-22). */
export const businessTop = 99
/** Collective, one flat price. */
export const collectivePrice = catalogItem('collective_base').month.listCents / 100

/** Planner key to the server meter that enforces it. These nine are everything the slider sells. */
export const meterKeys = {
  codes: 'space_qr',
  redirects: 'space_qr_scheduled_redirects',
  contacts: 'space_crm',
  circles: 'space_circles',
  funnels: 'space_funnels',
  journeys: 'space_journey_publish',
  cohorts: 'space_program_cohorts',
  rewards: 'space_loyalty_campaigns',
  notices: 'space_reward_notices',
} as const
type MeterKey = keyof typeof meterKeys
type Meter = readonly [key: MeterKey, label: string, floor: number, top: number]
type Bucket = { title: string; apps: ProductId[]; meters: Meter[] }

/** What Collective enforces for a sold limit. Unlimited reads as Infinity, so a comparison needs no special case. */
const collectiveLimit = (key: MeterKey) => FEBRUARY_METER_LIMITS[meterKeys[key]].collective ?? Infinity
/** Floor: the Business standard. Top: what a full share buys at the top of the slider. It is Collective's
 *  number, or `reach` where Collective is unlimited, so Business never passes Collective. */
function meter(key: MeterKey, label: string, reach = 0): Meter {
  const top = collectiveLimit(key)
  return [key, label, FEBRUARY_METER_LIMITS[meterKeys[key]].business as number, Number.isFinite(top) ? top : reach]
}
export const buckets: Bucket[] = [
  { title: 'QR Studio', apps: ['qr'], meters: [meter('codes','Active QR codes'), meter('redirects','Scheduled redirects')] },
  { title: 'Relay & Campaigns', apps: ['messages','drive'], meters: [meter('contacts','Saved contacts')] },
  { title: 'Circles', apps: ['circles'], meters: [meter('circles','Hosted Circles')] },
  { title: 'Websites', apps: ['web'], meters: [meter('funnels','Active funnels',45)] },
  { title: 'Journeys & Programs', apps: ['learn','program'], meters: [meter('journeys','Published Journeys',60), meter('cohorts','Active Runs')] },
  { title: 'Check-in & Loyalty', apps: ['loyal'], meters: [meter('rewards','Loyalty campaigns'), meter('notices','Reward notices / month')] },
]

/** One share is a sixth of the extra when every group has 100. A group can hold twice that and no more: at
 *  200 it reaches its top at the top of the slider, so no dollar can go to usage a plan already includes. */
export const shareTotal = 600
export const shareMax = 200
export const presets = {
  Balanced: [100,100,100,100,100,100],
  Studio: [80,150,130,80,60,100],
  'Event host': [170,120,130,60,40,80],
  Agency: [140,200,20,190,30,20],
  Educator: [50,100,130,70,200,50],
}
export const direct = { qr: 12, events: 12, book: 19 }
/** What each standalone app includes. Business includes at least as much (owner ruling 4A). */
export const standaloneLimits = { codes: 25, stations: 5, rooms: 5 }
export const expansions = { maps: 6, chart: 9 }
/** Partner Spaces a Collective can link. The cap is COLLECTIVE_PARTNER_CAP (lib/pricing/pricing-grid.ts), which is
 *  too heavy for the calculator to import; plan-preview.test.ts holds the two together. */
export const partnerSpaces = 10
export type Plan = {
  price: number; parts: number[]; held: number[]; annual: boolean; mode: 'solo'|'space'
  selected: (keyof typeof expansions)[]; standalone: (keyof typeof direct)[]
}
export const startPlan = (): Plan => ({
  price: businessTop, parts: [...presets.Balanced], held: [], annual: false, mode: 'space', selected: [], standalone: ['qr'],
})
/** A limit as people read it. */
export const amountText = (n: number) => Number.isFinite(n) ? n.toLocaleString('en-US') : 'Unlimited'
/** A group's share of the extra usage, as a whole percent. */
export const shareText = (part: number) => Math.round(part / shareTotal * 100) + '%'
const add = (x:number,y:number)=>x+y
function integer(n: unknown, min: number, max: number): n is number {
  return typeof n==='number' && Number.isSafeInteger(n) && n>=min && n<=max
}
function picks<T>(raw: unknown, allowed: readonly T[]): raw is T[] {
  return Array.isArray(raw) && raw.length<=allowed.length && new Set(raw).size===raw.length && Array.from(raw).every(x=>allowed.includes(x))
}
export function isPlan(value: unknown): value is Plan {
  if (!value || typeof value!=='object') return false
  const s = value as Partial<Plan>
  return (integer(s.price,businessPrice,businessTop) || s.price===collectivePrice) && typeof s.annual==='boolean' && (s.mode==='solo' || s.mode==='space') &&
    picks(s.selected,['maps','chart']) && picks(s.standalone,['book','events','qr']) &&
    picks(s.held,buckets.map((_,i)=>i)) && s.held.length<=buckets.length-2 &&
    Array.isArray(s.parts) && s.parts.length===buckets.length && Array.from(s.parts).every(n=>integer(n,0,shareMax)) &&
    s.parts.reduce(add,0)===shareTotal
}
const planFormat='freq-plan-v4'
/** Where this browser keeps the plan being built. */
export const planStorageKey='frequency:estimate:v4'
/** Nothing was sold on an earlier format, so an older file is refused with a reason, never converted. */
export class OldPlanError extends Error {
  constructor(){super('This plan was saved with earlier prices and limits. Build it again to see the current ones.')}
}
export function importPlan(raw: string): Plan {
  if (raw.length>32768) throw new Error('Choose a plan under 32 KB.')
  const input=JSON.parse(raw)
  if (typeof input?.format==='string' && /^freq-plan-v[123]$/.test(input.format)) throw new OldPlanError()
  if (input?.format!==planFormat || !isPlan(input.plan)) throw new Error('Choose a saved Frequency plan.')
  const {mode,annual,price,parts,held,selected,standalone}=input.plan as Plan
  return { mode,annual,price,parts,held,selected,standalone }
}

/** What a Space plan includes. Collective is flat, so its mix changes nothing. */
export function limits(s:Plan) {
  const out:Record<string,number>={}
  buckets.forEach((g,i)=>g.meters.forEach(([key,,floor,top])=>{
    out[key]=s.price===collectivePrice?collectiveLimit(key):
      floor+Math.floor((s.price-businessPrice)*s.parts[i]*(top-floor)/((businessTop-businessPrice)*shareMax))
  }))
  return out
}
export function quote(s:Plan) {
  if(!isPlan(s))throw new Error('Invalid plan.')
  const base=s.mode==='space'?s.price:s.standalone.reduce((n,k)=>n+direct[k],0)
  const addOns=s.selected.reduce((n,k)=>n+expansions[k],0)
  const multiplier=s.annual?10:1
  const monthly=base+addOns
  const collective=s.mode==='space' && s.price===collectivePrice
  const capacity:Record<string,number>=s.mode==='space'?limits(s):{}
  if(s.mode==='solo') {
    if(s.standalone.includes('qr'))capacity.codes=standaloneLimits.codes
    if(s.standalone.includes('events'))capacity.stations=standaloneLimits.stations
    if(s.standalone.includes('book'))capacity.rooms=standaloneLimits.rooms
  }
  return { base, addOns, monthly, invoice:monthly*multiplier, collective, capacity,
    title:s.mode==='solo'?'Standalone':collective?'Collective':'Business',
    referralCents:base*multiplier*20, wholesaleCents:base*multiplier*75 }
}
export function exportPlan(s:Plan) {
  const {monthly,invoice}=quote(s)
  return JSON.stringify({format:planFormat,plan:s,monthlyList:monthly,bill:invoice,note:'Planning estimate only.'},null,2)
}

// Largest remainders keep the sum exact and give ties to the earlier bucket. A bucket that would pass its
// room is filled, and the rest is shared again between the others.
function distribute(total:number, weights:number[], ids:number[], room:number[]):number[] {
  const out=weights.map(()=>0)
  let open=ids, left=total
  while(open.length&&left>0){
    const sum=open.map(i=>weights[i]).reduce(add,0)
    const denom=sum||open.length
    const exact=(i:number)=>left*(sum?weights[i]:1)
    const full=open.filter(i=>exact(i)>room[i]*denom)
    if(full.length){
      for(const i of full){out[i]=room[i];left-=room[i]}
      open=open.filter(i=>!full.includes(i))
      continue
    }
    const ranked=open.map(i=>({i,rest:exact(i)%denom})).sort((a,b)=>b.rest-a.rest||a.i-b.i)
    for(const i of open)out[i]=Math.floor(exact(i)/denom)
    const remaining=left-open.map(i=>out[i]).reduce(add,0)
    for(let k=0;k<remaining;k++)out[ranked[k].i]++
    break
  }
  return out
}
/** Can this mix change anything? Not on Collective, and not at the base price. */
export const adjustable = (s:Plan) => s.mode==='space'&&s.price>businessPrice&&s.price<=businessTop
/** The least and most one group can hold while the locked groups stay put. */
export function shareRange(s:Plan, index:number) {
  const others=s.parts.filter((_,i)=>i!==index&&!s.held.includes(i)).length
  const open=shareTotal-s.held.filter(i=>i!==index).map(i=>s.parts[i]).reduce(add,0)
  return {min:Math.max(0,open-others*shareMax),max:Math.min(shareMax,open)}
}
export function shift(s:Plan, index:number, value:number):Plan {
  if(!adjustable(s)||!integer(index,0,buckets.length-1)||!Number.isFinite(value)||s.held.includes(index))return s
  const free=s.parts.map((_,i)=>i).filter(i=>i!==index&&!s.held.includes(i))
  const {min,max}=shareRange(s,index)
  const next=Math.max(min,Math.min(Math.round(value),max))
  const rest=shareTotal-next-s.held.map(i=>s.parts[i]).reduce(add,0)
  const spread=distribute(rest,s.parts,free,s.parts.map(()=>shareMax))
  return {...s, parts:s.parts.map((prev,i)=>i===index?next:s.held.includes(i)?prev:spread[i])}
}
export type Need = { key:string; amount:number }
export const measures=buckets.flatMap((g,index)=>g.meters.map(([key,label,min,ref])=>({key:key as string,label,min,ref,index})))
/** The lowest plan that covers every need: a Business budget first, then Collective when only it does. */
export function findFit(s:Plan, needs:Need[], requireCollective:boolean, adjust:boolean):Plan|null {
  if(s.mode!=='space'||(!needs.length&&!requireCollective)||
    needs.some(n=>!integer(n.amount,1,100000000)||!measures.some(m=>m.key===n.key)))return null
  const covers=(draft:Plan)=>{const cap=limits(draft);return needs.every(n=>cap[n.key]>=n.amount)}
  const free=s.parts.map((_,i)=>i).filter(i=>!s.held.includes(i))
  for(let price=businessPrice;!requireCollective&&price<=businessTop;price++){
    const draft={...s,price}
    if(covers(draft))return draft
    if(!adjust||price===businessPrice)continue
    const floor=s.parts.map((v,i)=>s.held.includes(i)?v:0)
    for(const n of needs){
      const m=measures.find(row=>row.key===n.key)!
      floor[m.index]=Math.max(floor[m.index],
        Math.ceil((n.amount-m.min)*(businessTop-businessPrice)*shareMax/((price-businessPrice)*(m.ref-m.min))))
    }
    const rest=shareTotal-floor.reduce(add,0)
    if(rest<0||floor.some(n=>n>shareMax)||s.held.some(i=>floor[i]!==s.parts[i]))continue
    const spread=distribute(rest,s.parts.map((n,i)=>Math.max(0,n-floor[i])),free,floor.map(n=>shareMax-n))
    draft.parts=floor.map((n,i)=>n+spread[i])
    if(isPlan(draft)&&covers(draft))return draft
  }
  const collective={...s,price:collectivePrice}
  return covers(collective)?collective:null
}
