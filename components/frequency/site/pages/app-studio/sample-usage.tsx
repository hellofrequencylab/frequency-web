import { amountText, buckets } from '@/lib/apps/plan-preview'
import type { ServerResult } from '@/lib/apps/plan-rehearsal'
import type { ProductId } from '@/lib/apps/products'

const number=(value:number)=>value.toLocaleString('en-US')

// These are shared test allowances, never the user's account entitlements.
export function SampleUsage({id,trial}:{id:ProductId;trial?:ServerResult}) {
  if(!trial?.summary || !trial.state.plan || trial.summary.expired)return null
  const {summary,state:{plan,used},savedCodes}=trial
  const extra=plan.selected.some(key=>key===id)
  if(plan.mode==='solo' && !extra && !plan.standalone.some(key=>key===id))return null
  const group=buckets.find(bucket=>bucket.apps.includes(id))
  const meters=group?.meters.filter(([key])=>Object.hasOwn(summary.limits,key))??[]
  if(!extra && !meters.length)return null
  return <aside className="me-usage" aria-label="Sample Studio test usage">
    <strong>Sample Studio test · {summary.title} · ${number(summary.total)}{summary.interval===12?' upfront for the year':'/mo'}</strong>
    {extra && <div>Extra capacity selected</div>}
    {group && meters.length>0 && <>
      {group.apps.length>1 && plan.mode==='space' && <div>Shared limits for {group.title}</div>}
      <dl>{meters.map(([key,label])=>{
        const count=used[key]??0
        const cap=summary.limits[key]
        return <div key={key}>
          <dt>{label}</dt>
          <dd>{number(count)} of {amountText(cap)}{count>=cap ? count>cap?' · Over limit':' · At limit':''}</dd>
        </div>
      })}</dl>
    </>}
    {id==='qr' && savedCodes!==undefined && <div>{number(savedCodes)} saved in QR Studio · {number(Math.max(0,(used.codes??0)-savedCodes))} simulated</div>}
    <a href="#plans">Adjust the test plan</a>
  </aside>
}
