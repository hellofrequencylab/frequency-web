import { slugify } from '@/lib/utils'
import { PRODUCTS, appAliases, inGroup, type BuiltIn, type ProductId } from '@/lib/apps/products'

export const goals: { key: string; label: string; apps: ProductId[] }[] = [
  { key:'host', label:'Host an event', apps:['events','door','time','qr','drive','hunt','book'] },
  { key:'connect', label:'Build community', apps:['circles','members','messages','spot','cards','give','events','hunt','door'] },
  { key:'sell', label:'Sell or take bookings', apps:['book','shop','market','members','messages','give','web'] },
  { key:'grow', label:'Reach more people', apps:['drive','messages','qr','insight','spot','web','guide','device'] },
  { key:'teach', label:'Create & teach', apps:['learn','program','audio','chart','maps','spot','web'] },
  { key:'manage', label:'Run a team', apps:['staff','time','maps','messages','book','insight','guide'] },
  { key:'network', label:'Connect Spaces', apps:['partner','network','hunt','circles'] },
]

export const sortLabels = {
  auto:'By category', name:'A to Z', reverse:'Z to A',
}
export type Sort = keyof typeof sortLabels
export const scopes = ['All apps','Standalone','Business add-ons','Connected Spaces','Pilots','First pilot','Connected workflows','Later expansion','Launch hold']

export function normal(text:string) {
  return slugify(text).replaceAll('-',' ')
}
export function matches(text:string,query:string) {
  const hay=normal(text)
  return normal(query).split(/\s+/).every(word=>hay.includes(word))
}
function relevance(title:string,other:string,query:string) {
  const label=normal(title)
  if (label===query) return 0
  if (label.startsWith(query)) return 1
  if (label.includes(query)) return 2
  if (matches(other,query)) return 3
  return 4
}
function alphabet(a:string,b:string) {return a.localeCompare(b,'en',{sensitivity:'base'})}
export function compareApps(a:ProductId,b:ProductId,sort:Sort,query:string) {
  const az=alphabet(PRODUCTS[a][0],PRODUCTS[b][0])
  if (sort==='name'||sort==='reverse') return sort==='name'?az:-az
  const rank=(id:ProductId)=>relevance(PRODUCTS[id][0],[PRODUCTS[id][2],appAliases[id]].join(' '),normal(query))
  return rank(a)-rank(b)||az
}
export function compareFeatures(a:BuiltIn,b:BuiltIn,sort:Sort,query:string) {
  const az=alphabet(a.label,b.label)
  if (sort==='auto' && query) return relevance(a.label,a.home,normal(query))-relevance(b.label,b.home,normal(query))||az
  return sort==='reverse'?-az:az
}
export function relatedToGoal(feature:BuiltIn,goal:typeof goals[number]) {
  if (feature.label==='Plan & billing') return goal.key==='manage'
  return feature.hosts.some(id=>goal.apps.includes(id))
}
export function categoryTotal(group:string,apps:ProductId[],tools:BuiltIn[],mode:string) {
  return (mode==='Built in'?0:apps.filter(id=>group==='All apps'||inGroup(id,group)).length)+(mode==='Apps'?0:tools.length)
}
