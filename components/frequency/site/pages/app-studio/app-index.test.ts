import { describe, expect, it } from 'vitest'
import { allBuiltIns, appIds, builtIns, PRODUCTS } from '@/lib/apps/products'
import { categoryTotal, compareApps, compareFeatures, goals, matches, relatedToGoal } from './app-index'

describe('Browsing the app library', () => {
  it('covers the full library through tasks without duplicating products inside a task', () => {
    expect(new Set(goals.flatMap(g => g.apps))).toEqual(new Set(appIds))
    for (const task of goals) expect(new Set(task.apps).size).toBe(task.apps.length)
    for (const tool of allBuiltIns) expect(goals.some(goal => relatedToGoal(tool,goal))).toBe(true)
  })
  it('counts shared apps once in All, including them in each relevant category', () => {
    expect(categoryTotal('All apps',appIds,allBuiltIns,'All')).toBe(48)
    expect(categoryTotal('Business',appIds,builtIns.Business,'Apps')).toBe(23)
    expect(categoryTotal('Personal',appIds,builtIns.Personal,'Apps')).toBe(4)
    expect(categoryTotal('Personal',appIds,builtIns.Personal,'Built in')).toBe(builtIns.Personal.length)
  })
  it('orders apps and tools consistently, prioritizing title matches over mentions', () => {
    expect(matches('Check-in & Loyalty','check in')).toBe(true)
    expect(matches('Café listings','cafe')).toBe(true)
    expect(compareApps('time','book','auto','Calendar')).toBeLessThan(0)
    expect(compareApps('market','shop','auto','market')).toBeLessThan(0)
    const names=[...appIds].sort((a,b)=>compareApps(a,b,'name','')).map(id=>PRODUCTS[id][0])
    expect(names[0]).toBe('Airwaves')
    const tools=[...allBuiltIns].sort((a,b)=>compareFeatures(a,b,'reverse',''))
    expect(tools.at(-1)?.label).toBe('Academy')
  })
})
