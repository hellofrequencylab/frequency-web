import { PRODUCTS, allBuiltIns, appAliases, relayWorkspaces } from '@/lib/apps/products'
import { compareTaskOrder, scoreTask, taskOrder, taskTerms } from '@/lib/apps/task-index'
import { stories, type AppId } from './app-stories'

export function rankedApps(query: string, ids: AppId[] = taskOrder) {
  if (!query.trim()) return ids
  return ids.map(id=>{
    const { label,aliases } = taskTerms(id,true)
    const terms = allBuiltIns.filter(item=>item.hosts.includes(id)).map(item=>item.label)
    const score = scoreTask(query,[PRODUCTS[id][0], label],
      [...aliases,...terms,...(id==='messages'?[relayWorkspaces.sales,'pipeline']:[])],
      [...PRODUCTS[id],appAliases[id] ?? '',stories[id].does])
    return {id,score}
  }).filter(row=>row.score>0).sort((a,b)=>b.score-a.score || compareTaskOrder(a.id,b.id)).map(row=>row.id)
}
