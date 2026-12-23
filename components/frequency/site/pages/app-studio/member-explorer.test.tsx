// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { appNotes } from '@/app/(marketing)/build/apps/app-notes'
import { appIds, appSlug, myApps, PRODUCTS } from '@/lib/apps/products'
import { emptyRehearsal, project, rehearse, type Runner } from '@/lib/apps/plan-rehearsal'
import { MemberExplorer } from './member-explorer'

let host:HTMLDivElement
let root:Root
beforeEach(()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  HTMLDialogElement.prototype.showModal=function(){this.open=true}
  HTMLDialogElement.prototype.close=function(){this.open=false}
  sessionStorage.clear()
  history.replaceState(null,'','/apps')
  host=document.createElement('div')
  document.body.appendChild(host)
  root=createRoot(host)
})
afterEach(async()=>{
  await act(async()=>root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})
async function render(openStudio=false) {
  let state=emptyRehearsal()
  const run:Runner = async request=>{
    const result=rehearse(state,request)
    state=result.state
    return {...result,summary:project(state)}
  }
  const personal={entries:myApps({charts:true,team:false,trails:true}),home:null,scope:'personal'}
  const studio={entries:[{id:'time' as const,name:'Calendar',section:'Business' as const,href:'/spaces/sample-studio/manage/calendar',summary:'Upcoming events'}],scope:'space',home:'/spaces/sample-studio/manage'}
  await act(async()=>root.render(<MemberExplorer personal={personal} studio={studio} notes={appNotes}
    openStudio={openStudio} links={{library:'/build',planner:'/pricing'}} testPlanAction={run}
    initialTrial={{state,summary:null}}/>))
}
async function follow(fragment:string) {
  expect(host.querySelector('a[href="'+fragment+'"]'),fragment).toBeTruthy()
  await visit(fragment)
}
// An address someone saved, such as an old sales link that no page shows any more.
async function visit(fragment:string) {
  await act(async()=>{
    history.pushState(null,'',location.pathname+location.search+fragment)
    window.dispatchEvent(new Event('hashchange'))
  })
}
async function press(label:string) {
  const button=[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()===label)
  expect(button,label).toBeDefined()
  await act(async()=>button!.click())
}
it('keeps all app profiles, pricing and the two launchers in the logged-in workspace',async()=>{
  await render()
  for (const id of appIds) expect(host.querySelector('a[href="#about/'+appSlug(id)+'"]'),id).toBeTruthy()
  await follow('#about/calendar')
  await visit('#sales/calendar')
  await follow('#plans')
  expect(host.querySelectorAll('.pb-markers button')).toHaveLength(3)
  await act(async()=>host.querySelectorAll<HTMLButtonElement>('.pb-markers button')[2].click())
  await press('Review plan')
  await press('Try this plan in Sample Studio')
  expect(host.querySelector('.pc-trial a')?.getAttribute('href')).toBe('#space-apps')
  await press('Add one')
  await follow('#space-apps')
  expect(host.textContent).toContain('$990 upfront')
  expect(host.querySelector('.fq-main')?.getAttribute('href')).toBe('/spaces/sample-studio/manage/calendar')
  await follow('#library')
  await follow('#about/qr-studio')
  expect(host.querySelector('.me-usage')?.textContent).toContain('1 of 62')
  await visit('#sales/qr-studio')
  expect(host.querySelector('.me-usage')?.textContent).toContain('$990 upfront for the year')
  await follow('#plans')
  await press('Review plan')
  expect(host.querySelector('.pc-trial')?.textContent).toContain('1 of 62 used')
  await press('Clear test')
  await follow('#library')
  await follow('#about/qr-studio')
  expect(host.querySelector('.me-usage')).toBeNull()
  await follow('#my-apps')
  expect(host.querySelector('a[href="/apps/onesky"]')).toBeTruthy()
  await follow('#library')
  expect(host.querySelector('h1')?.textContent).toBe('App library')
})
it('retains category filters when returning from a direct Space link',async()=>{
  history.replaceState(null,'','/apps?space=sample-studio&category=business')
  await render(true)
  expect(location.hash).toBe('#space-apps')
  await follow('#library')
  await follow('#about/calendar')
  await follow('#')
  expect(location.search).toBe('?category=business')
  expect(host.querySelector('h1')?.textContent).toBe('App library')
})

it('opens every app page, from its old sales link too, with the right picture and a way back',async()=>{
  await render()
  for (const id of appIds) {
    const slug=appSlug(id)
    for (const page of ['about','sales']) {
      await (page==='about'?follow:visit)('#'+page+'/'+slug)
      expect(host.querySelector('h1')?.textContent,slug).toBe(PRODUCTS[id][0])
      const image=host.querySelector('.ao-screen img')
      expect(image?.getAttribute('src'),slug).toBe('/brand/app-screens/'+id+'.webp')
      expect(image?.getAttribute('alt'),slug).toContain(PRODUCTS[id][0])
      expect(host.querySelectorAll('.ao-begin li'),slug).toHaveLength(3)
    }
    await follow('#')
    expect(host.querySelector('h1')?.textContent).toBe('App library')
  }
},90000)
