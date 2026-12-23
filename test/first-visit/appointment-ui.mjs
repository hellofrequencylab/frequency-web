import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
// Build the two live components against the in-process browser bridge, with no app server or network.
if (!process.env.APPOINTMENT_UI) throw Error('Set APPOINTMENT_UI to a private temporary output folder')
const root = process.cwd(),
  dest = path.resolve(process.env.APPOINTMENT_UI)
const req = createRequire(import.meta.url)
const vite = createRequire(req.resolve('vitest/package.json')).resolve('vite')
const { build } = await import(pathToFileURL(vite))
const mock = {
  '@/components/billing/checkout-panel': 'export default ()=>null',
  '@/lib/billing/stripe-browser': 'export const warmStripeBrowser=()=>{}',
  '@/app/(main)/marketplace/commerce-actions': 'export const settleCommerceOrderAction=()=>{throw Error()}',

  'next/navigation': 'export const useRouter=()=>({refresh(){}})',
  'next/link': "export default 'a'",
  '@/components/funnels/next-step-link': 'export const FunnelNextStep=()=>null',
  '@/app/(main)/events/guest-rsvp-actions': 'export const submitGuestRsvp=(data)=>window.action("reserve",data)',
  '@/lib/spaces/booking-actions':
    'export const createBooking=(...args)=>window.action("place",args),listOpenSlotsForService=(...args)=>window.action("slots",args), rescheduleBooking=other, createGuestBookingAction=other, startServiceDeposit=other, listGuestOpenSlotsAction=other;function other(){throw Error("unexpected call")}',
}
const entry = path.join(root, 'fixture-local.tsx')
await build({
  root,
  envDir: false,
  publicDir: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production'), 'process.env': {} },
  configFile: false,
  resolve: {
    alias: [
      ...Object.keys(mock).map((name, i) => ({ find: name, replacement: 'virtual-stub-' + i })),
      { find: '@', replacement: root },
    ],
  },
  plugins: [
    {
      name: 'fixture-local',
      enforce: 'pre',
      resolveId(id) {
        if (id === entry || id.startsWith('virtual-stub-')) return id
      },
      load(id) {
        if (id.startsWith('virtual-stub-')) return Object.values(mock)[Number(id.split('-').pop())]
        if (id === entry)
          return `
 import React,{useState} from 'react'
 import {createRoot} from 'react-dom/client'
 import {GuestRsvpForm} from './components/events/guest-rsvp-form'
 import {BookingPicker} from './components/spaces/booking-picker'
 import './app/globals.css'
 import './app/themes/active/core'
 import './app/themes/active/alias'
 import './app/themes/active/members-ui'
 import './app/themes/active/kit-members'
 window.sequence=0
 function Fixture(){
   const [result,show]=useState('')
   const {view,props}=window.input
   return <main className="mx-auto max-w-2xl space-y-5 px-5 py-8">
    <p className="text-meta text-muted">SAMPLE STUDIO · LOCAL TEST</p>
    <h1 className="text-2xl font-bold">{view==='guest'?'Sample Open Evening':view==='book'?'Book a follow-up':'Staff and member checks'}</h1>
    {view==='guest'?<GuestRsvpForm {...props}/>:view==='book'?<BookingPicker {...props}/>:['scan','claim','calendar','mine','cancel'].map(key=><button key={key} id={key} onClick={async()=>{show("");show(JSON.stringify({value:await window.action(key),sequence:++window.sequence}))}}>{key}</button>)}
    <output>{result}</output>
   </main>
 }
 createRoot(document.getElementById('app')).render(<Fixture/>)
 `
      },
    },
  ],
  build: {
    outDir: dest,
    emptyOutDir: false,
    lib: { entry, name: 'SampleStudio', formats: ['iife'], fileName: () => 'local.js', cssFileName: 'local' },
    minify: false,
  },
})
fs.writeFileSync(
  path.join(dest, 'index.html'),
  '<!doctype html><html lang="en" data-design="frequency"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="./local.css"><body class="bg-background text-text"><div id="app" data-kit="members"></div><script src="./local.js"></script></body></html>',
)
