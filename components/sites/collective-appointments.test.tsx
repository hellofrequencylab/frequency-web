// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { vi, it, expect } from 'vitest'
import { CollectiveAppointments } from './collective-appointments'
import { PracticeSettings } from './collective-practice-settings'
import { businessHours } from '@/lib/sites/collective-week'
const fx=vi.hoisted(()=>({send:vi.fn(),action:vi.fn()}))
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions',()=>({submitContactForm:fx.send}))
vi.mock('@/lib/sites/collective-week-actions',()=>({practiceAction:fx.action}))
const roster=Array.from({length:6},(_,i)=>({name:'Guest '+i,role:'Practice',photo:'/pic'+i+'.jpg',key:'p'+i}))
it('renders six circular photos and requests the selected session only after explicit submission',async()=>{
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
 const div=document.createElement('div')
 document.body.append(div)
 const root=createRoot(div)
 fx.action.mockResolvedValue({times:{starts:[540,570],rooms:{540:['Office'],570:['Office']}}})
 await act(async()=>root.render(<CollectiveAppointments roster={roster} origin="https://example.org"><div>Rental</div></CollectiveAppointments>))
 const click=(text:string)=>act(async()=>Array.from(div.querySelectorAll('button')).find(x=>x.textContent?.includes(text))!.click())
 await click('See a practitioner')
 expect(div.querySelectorAll('img').length).toBe(6)
 await click('Guest 4')
 expect(fx.action.mock.calls.at(-1)?.[0].key).toBe('p4')
 await click('9:30 am')
 expect(div.querySelector('form')?.textContent).toContain('Guest 4')
 expect(div.querySelector('form')?.textContent).toContain('10:30 am')
 expect(fx.send).not.toHaveBeenCalled()
 await act(async()=>root.unmount())
})
it('loads manager schedules with inherited hours',async()=>{
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
 const div=document.createElement('div');document.body.append(div)
 const root=createRoot(div)
 fx.action.mockResolvedValue({editors:{manager:true,practices:roster.map(p=>({...p,hours:businessHours(),mine:false,linked:false,handle:null,sync:false}))}})
 await act(async()=>root.render(<PracticeSettings direct/>))
 expect(div.querySelectorAll('img').length).toBe(6)
 expect(div.querySelectorAll('input[type=time]').length).toBe(12)
 expect(div.querySelector('input[type=time]')?.getAttribute('value')).toBe('09:00')
 expect(div.textContent).not.toContain('Sync busy')
 await act(async()=>root.unmount())
})
