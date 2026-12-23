import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { appIds, appSlug } from '@/lib/apps/products'
import { appNotes } from '@/app/(marketing)/build/apps/app-notes'
import { estimates, summarize } from './app-estimates'
import { reviews } from './app-audit'
import { AppReview } from './app-review'
import { destinations } from './app-overview'
import { hasOverview } from './app-overviews'

const links = {library:'/build',planner:'/pricing'}
const apps = appIds.filter(hasOverview)

describe('Release review',()=>{
  it('lists every app exactly once with a link to its page',()=>{
    expect(Object.keys(reviews).sort()).toEqual([...apps].sort())
    const html = renderToStaticMarkup(<AppReview notes={appNotes}/>)
    expect(html.match(/<details/g)).toHaveLength(apps.length)
    for (const id of apps) {
      expect(html).toContain('href="#about/'+appSlug(id)+'"')
    }
  })
  it('estimates app scope once, with separate development and verification time',()=>{
    expect(Object.keys(estimates).sort()).toEqual([...apps].sort())
    expect(summarize(apps)).toMatchObject({mean:76, build:[111,231],test:[99,178],lift:[210,409]})
    expect(summarize(apps.filter(id=>estimates[id].wave!=='Hold')).lift).toEqual([197,385])
    expect(summarize([]).mean).toBeNull()
    for(const id of apps) {
      const item=estimates[id]
      expect(item.rubric.every(mark=>Number.isInteger(mark)&&mark>=0&&mark<=5)).toBe(true)
      expect(item.lift[0]).toBeLessThanOrEqual(item.lift[1])
    }
  })
  it.each(apps)('%s names its member and management screens',id=>{
    expect(reviews[id].memberRoute).toMatch(/^\//)
    expect(reviews[id].adminRoute).toMatch(/^\//)
    expect(reviews[id].checks).toBeGreaterThan(0)
  })
  it('only routes Concierge to the authorized Inbox, and listeners to their own library',()=>{
    const space={launcher:'/apps',entries:{sales:'/pipeline'}}
    expect(destinations('guide',{...links,space})).toEqual([])
    expect(destinations('guide',{...links,space:{...space,entries:{messages:'/inbox'}}})).toEqual([{label:'Review questions in Relay',href:'/inbox'}])
    expect(destinations('audio',{...links,entries:{listen:'/apps/listen'}})).toEqual([{label:'Open Listen',href:'/apps/listen'}])
  })
})
