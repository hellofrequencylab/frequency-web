'use client'

import Link from 'next/link'
import { useId, useState, useTransition, type ReactNode } from 'react'
import { isError } from '@/lib/action-result'
import { EMAIL_DOMAIN_MANIFEST } from '@/lib/studio/entities/email-domain'
import { checkEmailIdentity, prepareEmailIdentity, provisionEmailIdentity, resetEmailIdentity, saveEmailIdentity } from '@/app/(main)/spaces/[slug]/settings/email/identity-actions'
import { checkSpaceInboxAddressAction, setUpSpaceInboxAddress } from '@/app/(main)/spaces/[slug]/settings/email/inbox-actions'
import { inboxStateLabel, type SpaceInboxState } from '@/lib/comms/space-inbox-address-core'
import type { emailDomainDnsInstructions } from '@/lib/spaces/email-domain-dns'
import { KitInput } from './kit-field'

// SENDER (EMAIL-198, canvas D9 Sender / P11b). Who this Space's email comes from and where replies go. Every Space
// has a Space address (replies land in Messages); a paid plan can send from its own verified domain. Same owner-only
// actions as before (identity-actions, inbox-actions); the field words come from the email-domain manifest.

export interface SenderProps {
  spaceId: string
  slug: string
  /** The website domain connected in Space settings, which the own-domain setup starts from. */
  domain: string | null
  paid: boolean
  paidPlan: boolean
  /** The Space address, when Space addresses are on. */
  address: { address: string; state: SpaceInboxState | null } | null
}

type Purpose = 'conversation' | 'marketing' | 'operational'
const label = (path: string) => EMAIL_DOMAIN_MANIFEST.fields.find((f) => f.path === path)?.label ?? path
const PURPOSES = (EMAIL_DOMAIN_MANIFEST.fields.find((f) => f.path === 'purpose')?.options ?? []) as { value: string; label: string }[]

function SpaceAddress({ spaceId, slug, address }: { spaceId: string; slug: string; address: NonNullable<SenderProps['address']> }) {
  const [state, setState] = useState<SpaceInboxState | null>(address.state)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const run = (task: () => ReturnType<typeof setUpSpaceInboxAddress>) => {
    if (pending) return
    setError('')
    setMessage('')
    start(async () => {
      const r = await task()
      if (isError(r)) return setError(r.error)
      setState(r.data.state)
      setMessage(r.data.message)
    })
  }
  return (
    <div className="v em-g8">
      <div className="f sb"><span className="lab">Replies go to</span><span className="t2" role="status">{inboxStateLabel(state)}</span></div>
      <span className="in em-sro cut">{address.address}</span>
      <span className="t2">People can write to this address and it lands in Messages. Once it is ready, your replies go out from it.</span>
      {state === 'pending' && <span className="t2">It is finishing on its own. DNS can take a few minutes.</span>}
      {state === 'paused' && <span className="t2">This address is paused. Write to support to switch it back on.</span>}
      <div className="f w em-g8">
        {state !== 'verified' && state !== 'paused' && (
          <button className="btn sm" type="button" disabled={pending} onClick={() => run(() => setUpSpaceInboxAddress(spaceId, slug))}>{state === 'failed' ? 'Set up my address again' : 'Set up my address'}</button>
        )}
        {state === 'pending' && <button className="btn sm" type="button" disabled={pending} onClick={() => run(() => checkSpaceInboxAddressAction(spaceId, slug))}>Check again</button>}
      </div>
      {message && <span className="t2" role="status">{message}</span>}
      {error && <span className="t2 em-rerr" role="alert">{error}</span>}
    </div>
  )
}

function OwnDomain({ spaceId, domain }: { spaceId: string; domain: string | null }) {
  const id = useId()
  const [values, setValues] = useState({ domain: domain ?? '', localPart: 'hello', displayName: '', purpose: 'conversation' })
  const [proof, setProof] = useState<{ token: string; name: string; segments: string[] } | null>(null)
  const [setup, setSetup] = useState<{ domainId: string; dns: ReturnType<typeof emailDomainDnsInstructions> } | null>(null)
  const [ready, setReady] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const run = (task: () => Promise<void>) => {
    if (pending) return
    setError('')
    start(async () => {
      try { await task() } catch (e) { setError(e instanceof Error ? e.message : 'Try again.') }
    })
  }
  const field = (path: 'domain' | 'localPart' | 'displayName') => (
    <label className="v em-g8" htmlFor={`${id}-${path}`}>
      <span className="lab">{label(path)}</span>
      <KitInput id={`${id}-${path}`} className="in" type="text" value={values[path]} disabled={pending || !domain} onChange={(e) => {
        setValues({ ...values, [path]: e.target.value })
        if (path === 'domain') { setProof(null); setSetup(null); setReady(false) }
      }} />
    </label>
  )
  if (!domain) return <span className="t2">Connect your website domain in Space settings first, then you can send from it.</span>
  return (
    <div className="v em-g16">
      {!ready && field('domain')}
      {!proof && !setup && (
        <div><button className="btn sm" type="button" disabled={pending} onClick={() => run(async () => {
          const r = await prepareEmailIdentity(spaceId, values.domain)
          if (isError(r)) throw new Error(r.error)
          setProof(r.data.ownership)
          setMessage('Add the TXT record below, then check ownership.')
        })}>Prepare domain</button></div>
      )}
      {proof && !setup && (
        <div className="v em-g8">
          <span className="t2">TXT name</span><code className="sand em-scode">{proof.name}</code>
          <span className="t2">TXT value, one record with these quoted parts</span><code className="sand em-scode">{proof.segments.map((s) => `"${s}"`).join(' ')}</code>
          <span className="t2">Keep your existing mailbox records. If DNS has not updated yet, check again later.</span>
          <div className="f w em-g8">
            <button className="btn sm ink" type="button" disabled={pending} onClick={() => run(async () => {
              const r = await provisionEmailIdentity(spaceId, values.domain, proof.token)
              if (isError(r)) throw new Error(r.error)
              setSetup(r.data)
              setMessage('Add the provider records below. Sending is checked on its own.')
            })}>Check ownership and connect</button>
          </div>
        </div>
      )}
      {setup && (
        <div className="v em-g8">
          <ul className="v em-g8">{setup.dns.records.map((r, i) => <li key={i}><code className="sand em-scode">{r.type} {r.name} {r.value}{r.priority !== undefined ? ` priority ${r.priority}` : ''}</code></li>)}</ul>
          <span className="t2">Sending: {ready ? 'Verified' : 'Waiting for DNS'}.</span>
          {!ready && <div><button className="btn sm" type="button" disabled={pending} onClick={() => run(async () => {
            const r = await checkEmailIdentity(spaceId, setup.domainId)
            if (isError(r)) throw new Error(r.error)
            setReady(r.data.sendingReady)
            setSetup({ domainId: r.data.domainId, dns: r.data.dns })
            setMessage(r.data.sendingReady ? 'Choose your sender name and address.' : 'DNS is still pending. Keep these records and check again later.')
          })}>Check sending records</button></div>}
        </div>
      )}
      {ready && setup && (
        <div className="v em-g16">
          {field('displayName')}
          {field('localPart')}
          <div className="v em-g8">
            <span className="lab">{label('purpose')}</span>
            <div className="seg em-flex">
              {PURPOSES.map((o) => <button key={o.value} type="button" className={values.purpose === o.value ? 'on' : undefined} aria-pressed={values.purpose === o.value} onClick={() => setValues({ ...values, purpose: o.value })}>{o.label}</button>)}
            </div>
          </div>
          <div><button className="btn sm ink" type="button" disabled={pending} onClick={() => run(async () => {
            const r = await saveEmailIdentity(spaceId, setup.domainId, values.localPart, values.displayName, values.purpose as Purpose)
            if (isError(r)) throw new Error(r.error)
            setMessage('New emails of this kind use this sender. Emails already queued keep theirs.')
          })}>Use this sender</button></div>
        </div>
      )}
      {pending && <span className="t2" role="status">Checking your email setup</span>}
      {message && <span className="t2" role="status">{message}</span>}
      {error && <span className="t2 em-rerr" role="alert">{error}</span>}
    </div>
  )
}

export function EmailSender({ spaceId, slug, domain, paid, paidPlan, address, children }: SenderProps & { children?: ReactNode }) {
  const [own, setOwn] = useState(false)
  const [note, setNote] = useState('')
  const [pending, start] = useTransition()
  return (
    <section className="card open">
      <div className="f sb em-sch"><h2 className="h2">Sender</h2></div>
      <div className="v em-g20 em-spad">
        <div className="v em-g8">
          <span className="lab">Sends as</span>
          <span className="t2">Your Space name, through Frequency. Replies stay with the Space.</span>
        </div>
        {address && <SpaceAddress spaceId={spaceId} slug={slug} address={address} />}
        {children}
        <div className="v em-g8">
          <span className="lab">Your own address</span>
          {!paid ? (
            paidPlan
              ? <span className="t2">Your own email domain is not switched on for this Space yet. Sending through Frequency keeps working.</span>
              : <span className="t2">Send from your own address on a paid plan. <Link className="lnk" href={`/spaces/${slug}/settings/billing`}>See Space plans</Link></span>
          ) : own ? <OwnDomain spaceId={spaceId} domain={domain} /> : (
            <div className="f w em-g8">
              <button className="btn sm" type="button" onClick={() => setOwn(true)}>Send from my own domain</button>
              <button className="btn sm txt" type="button" disabled={pending} onClick={() => start(async () => {
                const results = await Promise.all([resetEmailIdentity(spaceId, 'conversation'), resetEmailIdentity(spaceId, 'marketing')])
                const bad = results.find(isError)
                setNote(bad ? bad.error : 'New emails use the Frequency sender again.')
              })}>Use the Frequency sender</button>
            </div>
          )}
          {note && <span className="t2" role="status">{note}</span>}
        </div>
      </div>
    </section>
  )
}
