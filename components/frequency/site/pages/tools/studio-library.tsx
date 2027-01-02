'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { memberDesigns } from '@/lib/qr/member-designs'
import { readStaticDesign, type StaticDesign } from '@/lib/qr/static-design'
import { receiveStudioTransfer } from '@/lib/apps/studio-client'
import { Button } from '@/components/ui/button'
import { StaticCode } from './static-code'
import styles from './tools.module.css'

type Props = {profile: string; name: string; resume: boolean}
type Item = {id:string;design:StaticDesign}

export function StudioLibrary({profile, name, resume}: Props) {
  const [pending, review] = useState<StaticDesign | null>(null)
  const [items, list] = useState<Item[]>([])
  const [selected, open] = useState<Item | null>(null)
  const [deleting, confirm] = useState('')
  const [message, announce] = useState('')
  const [busy, wait] = useState(true)
  const [stale, lock] = useState(false)
  const request = useRef(0)
  useEffect(() => {
    let here = true
    const version = ++request.current
    const refresh = () => {
      ++request.current
      list([])
      review(null)
      open(null)
      lock(true)
      window.location.reload()
    }
    const checkSession = () => {
      if (!here || document.hidden) return
      void memberDesigns(profile, {type:'check'}).then(result => {
        if (here && !result.ok) refresh()
      }).catch(() => {
        if (here) lock(true)
      })
    }
    window.addEventListener('focus', checkSession)
    const restored = (event: PageTransitionEvent) => { if (event.persisted) refresh() }
    const changed = (event: StorageEvent) => {
      if (!event.key || event.key.endsWith('-auth-token')) refresh()
    }
    window.addEventListener('storage',changed)
    window.addEventListener('pageshow',restored)
    const fail = () => { if (here) announce('Could not open the copy. Return to the studio and try again.') }
    if (resume) {
      void receiveStudioTransfer('qr',profile).then(raw=>{
        if (!here) return
        const design = readStaticDesign(raw)
        if (design) review(design)
        else fail()
        history.replaceState(history.state,'',location.pathname)
      }).catch(fail)
    }
    void memberDesigns(profile,{type:'list'}).then(result=>{
      if (!here || request.current !== version) return
      if (result.ok) list(result.items)
      else announce(result.error)
    }).catch(fail).finally(()=>{ if (here) wait(false) })
    return () => {
      here = false
      window.removeEventListener('focus',checkSession)
      window.removeEventListener('storage',changed)
      window.removeEventListener('pageshow',restored)
    }
  },[profile,resume])

  async function change(command: Parameters<typeof memberDesigns>[1]) {
    if (busy) return
    wait(true)
    const version=++request.current
    try {
      const result = await memberDesigns(profile,command)
      if (version !== request.current) return
      if (!result.ok) { announce(result.error); return }
      list(result.items)
      if (command.type === 'save') review(null)
      confirm('')
      announce(command.type === 'save' ? 'Saved privately.' : 'Removed from your library.')
    } catch { announce('Check your connection and refresh before retrying.') }
    finally { wait(false) }
  }

  if (stale) return <p role="status">Please reload to verify your account.</p>
  return <div data-private="true">
    <section className={styles.wrap}>
      <h1 className="h-l">My private library</h1>
      <p>Signed in as {name}</p>
      <Link href="/apps/mindmap-studio">Open My maps</Link>
      <p role="status">{message}</p>
      {pending && <div className={styles.card}>
        <h2>Save this design to {name}?</h2>
        <p dir="ltr" style={{overflowWrap:'anywhere'}}>{pending.href}</p>
        <p>{pending.width} pixels square. Saving keeps the full address in your account.</p>
        <Button disabled={busy} onClick={()=>void change({type:'save',design:pending})}>Confirm private save</Button>
        <Button variant="secondary" disabled={busy} onClick={()=>review(null)}>Discard</Button>
      </div>}
      {!selected && <>
        <h2>QR designs</h2>
        <Link href="/tools/qr">Create a QR code</Link>
        {!busy && !items.length && !message && <p>No saved QR designs yet.</p>}
        <div className={styles.cards}>
          {items.map(item=><article key={item.id} className={styles.card}>
            <p dir="ltr" style={{overflowWrap:'anywhere'}}>{item.design.href}</p>
            <p>{item.design.width} px</p>
            {deleting === item.id ? <>
              <p>Remove this copy permanently? Printed codes will still work.</p>
              <Button disabled={busy} onClick={()=>void change({type:'remove',id:item.id})}>Confirm delete</Button>
              <Button disabled={busy} variant="secondary" onClick={()=>confirm('')}>Cancel</Button>
            </> : <>
              <Button disabled={busy} onClick={()=>open(item)}>Open</Button>
              <Button disabled={busy} variant="secondary" onClick={()=>confirm(item.id)}>Delete</Button>
            </>}
          </article>)}
        </div>
      </>}
      {selected && <Button onClick={()=>open(null)}>Back to saved designs</Button>}
    </section>
    {selected && <StaticCode key={selected.id} initialDesign={selected.design} libraryOwner={profile}/>}
  </div>
}
