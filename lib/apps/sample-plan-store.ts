import 'server-only'
import { planPreview } from './local-pricing'
import { emptyRehearsal, project, type Rehearsal } from './plan-rehearsal'

// Single-process development preview. Neither identity can be supplied by a form.
export const sampleId='10000000-0000-4000-8000-000000000004'
export const sampleOwner='10000000-0000-4000-8000-000000000003'
export function isolatedStudio(space:string|null, owner:string|null|undefined) {
  return planPreview && process.env.NEXT_PUBLIC_SUPABASE_URL==='http://localhost:3000/__sample'
    && space===sampleId && owner===sampleOwner
}
const local=globalThis as typeof globalThis & {
  frequencyLocalPlanV1?:Rehearsal
  frequencySampleWrite?:Promise<void>
}

// Serialize preview changes and sample batch creation, including their reads.
export async function withSampleLock<T>(run:()=>Promise<T>) {
  const tail=local.frequencySampleWrite??Promise.resolve()
  const pending=tail.then(run)
  local.frequencySampleWrite=pending.then(()=>undefined,()=>undefined)
  return pending
}
export const readSamplePlan=()=>local.frequencyLocalPlanV1??emptyRehearsal()
export function storeSamplePlan(value:Rehearsal) {
  if(isolatedStudio(sampleId,sampleOwner))local.frequencyLocalPlanV1=value
}
export function sampleQrBudget(space:string|null,owner:string|null|undefined) {
  if(!isolatedStudio(space,owner))return null
  const state=readSamplePlan()
  const summary=project(state)
  if(!summary || summary.expired || summary.limits.codes===undefined)return null
  const reserved=state.used.codes??0
  return {included:summary.limits.codes,reserved,available:Math.max(0,summary.limits.codes-reserved)}
}
