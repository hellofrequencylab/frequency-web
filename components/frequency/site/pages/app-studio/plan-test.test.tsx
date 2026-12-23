// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { emptyRehearsal, project, rehearse, type Runner } from '@/lib/apps/plan-rehearsal'
import { PlanBuilder } from './plan-builder'

let root: Root
let host: HTMLDivElement
let state=emptyRehearsal()
const server:Runner=async command=>{
  const result=rehearse(state,command)
  state=result.state
  return {...result,summary:project(state)}
}
beforeEach(()=>{
  sessionStorage.clear()
  state=emptyRehearsal()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  HTMLDialogElement.prototype.showModal=function(){this.open=true}
  HTMLDialogElement.prototype.close=function(){this.open=false}
  host=document.createElement('div')
  document.body.append(host)
  root=createRoot(host)
})
afterEach(async()=>{
  await act(async()=>root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})
async function click(label:string){
  const btn=[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()===label)
  expect(btn,label).toBeDefined()
  await act(async()=>btn!.click())
}
describe('Plan review and Sample Studio',()=>{
  it('reviews an annual marker, fills a meter, rejects overuse and tests renewal',async()=>{
    await act(async()=>root.render(<PlanBuilder site testPlanAction={server}/>))
    await act(async()=>host.querySelectorAll<HTMLButtonElement>('.pb-markers button')[2].click())
    await click('Review plan')
    expect(host.querySelector('dialog')?.textContent).toContain('$990 upfront')
    await click('Try this plan in Sample Studio')
    const trial=()=>host.querySelector('.pc-trial')!.textContent!
    expect(trial()).toContain('Renews at month 13')
    expect(host.querySelectorAll('.pc-trial option')).toHaveLength(9)
    await click('Fill to limit')
    await click('Add one')
    expect(trial()).toContain('At the limit')
    expect(state.used.codes).toBe(62)
    await click('Remove one')
    await click('Add one')
    expect(trial()).toContain('62 of 62 used')
    await click('Stop at renewal')
    await click('Next month')
    expect(trial()).toContain('Ends at month 13')
    expect(trial()).toContain('Test month 2')
    expect(trial()).toContain('62 of 62 used')
    await click('Keep renewal')
    expect(host.querySelector('.pc-trial a')?.getAttribute('href')).toBe('/apps?space=sample-studio')
    await click('Clear test')
    expect(trial()).toContain('Test cleared')
    expect(state.plan).toBeNull()
  })
  it('shows Collective as one flat price, chosen for partnering, and returns to the Business budget',async()=>{
    await act(async()=>root.render(<PlanBuilder site/>))
    await act(async()=>host.querySelectorAll<HTMLButtonElement>('.pc-stops button')[0].click())
    expect(host.querySelector('output')?.textContent).toContain('$49')
    await click('Collective')
    expect(host.querySelector('output')?.textContent).toContain('$149')
    expect(host.querySelector('.pb-rail')).toBeNull()
    expect(host.querySelector('.pb-partner')?.textContent).toContain('up to 10 other Spaces')
    expect(host.querySelectorAll('.pc-stat')).toHaveLength(9)
    expect(host.querySelector('.pc-usage')?.textContent).toContain('Unlimited')
    await click('Business')
    expect(host.querySelector('output')?.textContent).toContain('$49')
  })
  it('answers Collective when only Collective covers a need',async()=>{
    await act(async()=>root.render(<PlanBuilder site/>))
    await click('Find my price')
    const input=host.querySelector<HTMLInputElement>('.pc-need input')!
    const type=async(value:string)=>act(async()=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value)
      input.dispatchEvent(new Event('input',{bubbles:true}))
    })
    expect(host.querySelector('.pc-recommend')?.textContent).toContain('Business Space')
    await type('25000')
    expect(host.querySelector('.pc-recommend')?.textContent).toContain('Only Collective covers this.')
    expect(host.querySelector('.pc-recommend')?.textContent).toContain('$149')
    await type('25001')
    expect(host.querySelector('.pc-recommend')?.textContent).toContain('No plan covers this. Network')
  })
  it('refuses a plan saved with earlier prices, and says why',async()=>{
    await act(async()=>root.render(<PlanBuilder site/>))
    const input=host.querySelector<HTMLInputElement>('input[type=file]')!
    Object.defineProperty(input,'files',{value:[{size:30,text:async()=>'{"format":"freq-plan-v3"}'}]})
    await act(async()=>{input.dispatchEvent(new Event('change',{bubbles:true}))})
    expect(host.querySelector('.pc-notice')?.textContent).toContain('saved with earlier prices and limits')
  })
  it('keeps the ordinary preview read-only when the test action is unavailable',async()=>{
    await act(async()=>root.render(<PlanBuilder/>))
    await click('Review plan')
    expect(host.querySelector('.pc-trial')).toBeNull()
  })
  it('explains a missing session without losing the estimate',async()=>{
    await act(async()=>root.render(<PlanBuilder testPlanAction={async()=>null}/>))
    await click('Review plan')
    await click('Try this plan in Sample Studio')
    expect(host.querySelector('.pc-trial')?.textContent).toContain('Sign in')
    expect(host.querySelector('output')?.textContent).toContain('$99')
  })
})
