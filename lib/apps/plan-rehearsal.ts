import { importPlan, measures, quote, type Plan } from './plan-preview'

/** An isolated preview. No billing or permission code consumes these values. */
export type Rehearsal = {
  revision: number
  plan: Plan | null
  month: number
  used: Record<string, number>
  endsAt: number | null
}
export type Request =
  | {type:'read'}
  | {type:'apply'; revision:number; file:string}
  | {type:'use'|'fill'|'release'; revision:number; key:string}
  | {type:'next'|'cancel'|'resume'|'reset'; revision:number}
export type Response = { state:Rehearsal; issue?:'limit'|'changed'|'invalid'|'expired' }
export type ServerResult = Response & {savedCodes?:number;summary: ReturnType<typeof project>}
export type Runner = (request:Request)=>Promise<ServerResult|null>

export const emptyRehearsal = ():Rehearsal => ({revision:0,plan:null,month:1,used:{},endsAt:null})
export function project(s:Rehearsal) {
  if(!s.plan) return null
  const q=quote(s.plan)
  const interval=s.plan.annual ? 12 : 1
  const renewAt=Math.ceil(s.month/interval)*interval+1
  return {title:q.title,total:q.invoice,limits:q.capacity,interval,renewAt,
    expired:s.endsAt!==null && s.month>=s.endsAt}
}

// Every write checks its revision. A retried click cannot consume a second unit.
export function rehearse(s:Rehearsal, command:Request):Response {
  const invalid:Response={state:s,issue:'invalid'}
  if(!command || typeof command!=='object')return invalid
  if(command.type==='read')return {state:s}
  if(command.revision!==s.revision)return {state:s,issue:'changed'}
  const commit=(changes:Partial<Rehearsal>)=>({state:{...s,...changes,revision:s.revision+1}})
  if(command.type==='reset')return commit(emptyRehearsal())
  if(command.type==='apply'){
    if(typeof command.file!=='string')return invalid
    try {
      // Parse the selection only. Ignore all client totals, allowances and metadata.
      const plan=importPlan(command.file)
      if(!quote(plan).monthly)return invalid
      const existing=project(s)
      // A change of mix keeps the period and cancellation date. Usage survives every plan change.
      const sameTerm=existing&&!existing.expired&&s.plan?.annual===plan.annual
      return commit({plan,month:sameTerm?s.month:1,endsAt:sameTerm?s.endsAt:null})
    }catch{return invalid}
  }
  const q=project(s)
  if(!q)return invalid
  if(q.expired)return {state:s,issue:'expired'}
  if(command.type==='cancel')return commit({endsAt:q.renewAt})
  if(command.type==='resume')return commit({endsAt:null})
  if(command.type==='next'){
    const used={...s.used}
    for(const meter of measures) if(meter.label.endsWith('/ month'))delete used[meter.key]
    return commit({month:s.month+1,used})
  }
  if(command.type!=='use' && command.type!=='fill' && command.type!=='release')return invalid
  const key=command.key
  if(typeof key!=='string'||!Object.hasOwn(q.limits,key))return invalid
  // An unlimited allowance has nothing to fill.
  if(command.type==='fill'&&!Number.isFinite(q.limits[key]))return invalid
  const used=s.used[key]??0
  const max=q.limits[key]
  if(command.type!=='release'&&used>=max)return {state:s,issue:'limit'}
  const value=command.type==='release'?Math.max(0,used-1):command.type==='fill'?max:used+1
  return commit({used:{...s.used,[key]:value}})
}
