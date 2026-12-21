// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { vi, it, expect } from 'vitest'
import { CollectiveAppointments } from './collective-appointments'
import { PracticeSettings } from './collective-practice-settings'
import { businessHours } from '@/lib/sites/collective-week'
const fx=vi.hoisted(()=>({action:vi.fn()}))
vi.mock('@/lib/sites/collective-week-actions',()=>({practiceAction:fx.action}))
const roster=Array.from({length:6},(_,i)=>({name:'Guest '+i,role:'Practice',photo:'/pic'+i+'.jpg',key:'p'+i}))
it('introduces the session choices on home and keeps the staff shortcut on the directory',()=>{
 const home=renderToStaticMarkup(<CollectiveAppointments home roster={roster} origin="https://example.org"/>)
 const directory=renderToStaticMarkup(<CollectiveAppointments roster={roster} origin="https://example.org"/>)
 expect(home).toContain('Choose a practice and a time')
 expect(home.indexOf('Choose a practice and a time')).toBeLessThan(home.indexOf('aria-label="Practice"'))
 expect(home).not.toContain('Manage my practitioner hours')
 expect(directory).toContain('Manage my practitioner hours')
 expect(directory).not.toContain('Choose a practice and a time')
})
it('renders six circular photos and requests the selected session only after explicit submission',async()=>{
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
 const div=document.createElement('div')
 document.body.append(div)
 const root=createRoot(div)
 const choices=roster.map(p=>({key:p.key,room:'Counseling office',alternate:false}))
 const visit={keys:roster.map(p=>p.key),starts:{540:choices,570:choices},cents:12500}
 fx.action.mockReset().mockResolvedValue({visit})
 const modal=HTMLDialogElement.prototype
 const original={showModal:modal.showModal,close:modal.close}
 Object.assign(modal,{showModal:vi.fn(),close:vi.fn()})
 await act(async()=>root.render(<CollectiveAppointments roster={roster} origin="https://example.org"><div>Rental</div></CollectiveAppointments>))
 const click=(text:string)=>act(async()=>Array.from(div.querySelectorAll('button')).find(x=>x.textContent===text||x.getAttribute('aria-label')===text)!.click())
 await click('Book a session')
 expect(div.querySelectorAll('img').length).toBe(6)
 await click('View profile for Guest 4')
 expect(div.querySelector('dialog')?.textContent).toContain('Guest 4')
 await click('See times with Guest 4')
 await click('9:30 am')
 await click('View photos and details for Counseling office')
 expect(div.querySelector('dialog img')).toBeTruthy()
 await click('Close')
 await click('Preview checkout')
 const preview=div.querySelector('dialog')!
 expect(preview.textContent).toContain('Guest 4')
 expect(preview.textContent).toContain('10:30 am')
 expect(preview.textContent).toContain('Counseling office')
 expect(preview.textContent).toContain('$125')
 expect(preview.querySelector('input,form')).toBeNull()
 await click('Back to session')
 expect(div.querySelector('dialog')).toBeNull()
 await click('Request session')
 expect(div.querySelector('form select')).toBeNull()
 expect(fx.action.mock.calls.map(([x])=>x.op)).toEqual(['day'])
 fx.action.mockResolvedValueOnce({sent:true})
 await act(async()=>{div.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
 expect(fx.action).toHaveBeenLastCalledWith(expect.objectContaining({op:'request',key:'p4',minute:570,room:'Counseling office'}))
 expect(div.textContent).toContain('Request sent')
 Object.assign(modal,original)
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
