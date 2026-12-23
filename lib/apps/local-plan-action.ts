'use server'

import { getCurrentTeamAccess } from '@/lib/spaces/team-access'
import { countSampleCodes } from '@/lib/qr/code-quota'
import { isolatedStudio, readSamplePlan, sampleId, sampleOwner, storeSamplePlan, withSampleLock } from './sample-plan-store'
import { project, rehearse, type Request, type ServerResult } from './plan-rehearsal'

/** The stored counters represent test usage only. Add the actual sample codes
 * on read so the test controls can never erase codes or double-count them. */
export async function tryPlan(request:Request):Promise<ServerResult|null> {
  if(!isolatedStudio(sampleId,sampleOwner))return null
  return withSampleLock(async()=>{
    const access=await getCurrentTeamAccess(sampleId)
    if(!access?.isOwner||access.actor!==sampleOwner||access.space.slug!=='sample-studio')return null
    const stored=readSamplePlan()
    const actual=stored.plan || request?.type==='apply' ? await countSampleCodes() : 0
    if(actual===null)return null
    const combined=actual ? {...stored,used:{...stored.used,codes:(stored.used.codes??0)+actual}} : stored
    const result=rehearse(combined,request)
    const state=result.state
    if(!result.issue && request.type!=='read'){
      const used={...state.used}
      if(actual && state.plan){
        used.codes=Math.max(0,(used.codes??0)-actual)
        state.used={...used,codes:used.codes+actual}
      }
      storeSamplePlan({...state,used})
    }
    return {...result,summary:project(state),savedCodes:actual}
  })
}
