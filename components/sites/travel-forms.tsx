'use client'

import { useEffect, useId, useState, type FormEvent } from 'react'
import { Input, Textarea } from '@/components/ui/field'
import { TravelIcon, TravelMark } from '@/components/sites/travel-marks'
import { submitContactForm } from '@/app/(main)/spaces/[slug]/contact-form-actions'

// THE TRAVEL CLIENT PARTS (LIVE-3231; design export ui_kits/site/blocks.js letterForm, TravelAsk and TravelHeader). The letter and
// the question form go through the Space's one anonymous lead door (the Space resolved from the slug server-side, a honeypot and a
// rate limit above the write), the door every theme's forms use. Pressing "Get the letter" is the opt-in. A null slug is the
// editor's preview: the same markup, inert. The header is here for its two bits of state: the phone menu and the stuck bar.

type Status = 'idle' | 'loading' | 'done'

function useLead() {
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState<string | null>(null)
  async function send(slug: string | null, input: { name: string; email: string; message: string; optIn: boolean; company: string }) {
    if (slug === null || status === 'loading') return
    setError(null)
    setStatus('loading')
    try {
      const res = await submitContactForm({ slug, phone: '', ...input })
      if (res.ok) setStatus('done')
      else {
        setError(res.error)
        setStatus('idle')
      }
    } catch {
      setError('That did not send. Check your connection and try again.')
      setStatus('idle')
    }
  }
  return { status, error, send }
}

const HIDE = { display: 'none' } as const

export function TravelLetterForm({ slug, anchor, placeholder, buttonLabel, note, done }: { slug: string | null; anchor: boolean; placeholder: string; buttonLabel: string; note: string; done: string }) {
  const [email, setEmail] = useState('')
  const [company, setCompany] = useState('')
  const { status, error, send } = useLead()

  if (status === 'done') return <p className="tv-xs tv-muted" role="status">{done || 'You are on the list.'}</p>

  return (
    <>
      <form className="tv-inline" id={anchor ? 'letter' : undefined} onSubmit={(e: FormEvent) => { e.preventDefault(); void send(slug, { name: '', email, message: '', optIn: true, company }) }}>
        <Input className="tv-input" type="email" required autoComplete="email" placeholder={placeholder || 'you@example.com'} aria-label="Email address" value={email} onChange={(e) => setEmail(e.target.value)} disabled={slug === null} />
        <Input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" style={HIDE} value={company} onChange={(e) => setCompany(e.target.value)} />
        <button type="submit" className="tv-btn tv-btn--quiet" disabled={slug === null || status === 'loading'}>{buttonLabel || 'Get the letter'}</button>
      </form>
      {note && <p className="tv-xs tv-muted" style={{ marginTop: '8px' }}>{note}</p>}
      {error && <p className="tv-xs tv-muted" role="alert">{error}</p>}
    </>
  )
}

export function TravelAskForm({ slug, title, sub, nameLabel, emailLabel, questionLabel, questionPlaceholder, buttonLabel, done }: { slug: string | null; title: string; sub: string; nameLabel: string; emailLabel: string; questionLabel: string; questionPlaceholder: string; buttonLabel: string; done: string }) {
  const id = useId()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [company, setCompany] = useState('')
  const { status, error, send } = useLead()
  const off = slug === null

  return (
    <form className="tv-form tv-card tv-card--pad" onSubmit={(e: FormEvent) => { e.preventDefault(); void send(slug, { name, email, message, optIn: false, company }) }}>
      <div className="tv-row" style={{ gap: '12px' }}>
        <span className="tv-tile"><TravelMark name="letter" size={24} /></span>
        <div>
          <strong>{title}</strong>
          <div className="tv-xs tv-muted">{sub}</div>
        </div>
      </div>
      {status === 'done' ? (
        <p className="tv-small" role="status">{done || 'Thanks. A person will write back.'}</p>
      ) : (
        <>
          <div className="tv-field"><label htmlFor={`${id}n`}>{nameLabel}</label><Input className="tv-input" id={`${id}n`} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} disabled={off} /></div>
          <div className="tv-field"><label htmlFor={`${id}e`}>{emailLabel}</label><Input className="tv-input" id={`${id}e`} type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={off} /></div>
          <div className="tv-field"><label htmlFor={`${id}q`}>{questionLabel}</label><Textarea className="tv-input" id={`${id}q`} required placeholder={questionPlaceholder} value={message} onChange={(e) => setMessage(e.target.value)} disabled={off} /></div>
          <Input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" style={HIDE} value={company} onChange={(e) => setCompany(e.target.value)} />
          <button type="submit" className="tv-btn tv-btn--lg" disabled={off || status === 'loading'}>{buttonLabel}<TravelIcon name="send" /></button>
          {error && <p className="tv-xs tv-muted" role="alert">{error}</p>}
        </>
      )}
    </form>
  )
}

interface NavLink { label: string; href: string; current: boolean }

export function TravelHeaderBar({ over, name, home, links, callLabel, callHref }: { over: boolean; name: string; home: string; links: NavLink[]; callLabel: string; callHref: string | null }) {
  const [open, setOpen] = useState(false)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const on = () => setStuck(window.scrollY > 40)
    window.addEventListener('scroll', on, { passive: true })
    const first = window.requestAnimationFrame(on)
    return () => {
      window.removeEventListener('scroll', on)
      window.cancelAnimationFrame(first)
    }
  }, [])
  const nav = links.map((l) => <a key={l.href + l.label} href={l.href} aria-current={l.current ? 'page' : undefined}>{l.label}</a>)
  return (
    <header className={['tv-header', over && 'tv-header--over', open && 'is-open', stuck && 'is-stuck'].filter(Boolean).join(' ')}>
      <div className="tv-wrap tv-header__in">
        <a className="tv-logo" href={home} aria-label={`${name}, home`}>{name}</a>
        <nav className="tv-nav" aria-label="Main">{nav}</nav>
        {callHref && callLabel && <a className="tv-btn tv-btn--call" href={callHref}>{callLabel}</a>}
        <button type="button" className="tv-burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}><TravelIcon name="more" /></button>
      </div>
      <div className="tv-menu">
        {nav}
        {callHref && callLabel && <a className="tv-btn" href={callHref}>{callLabel}</a>}
      </div>
    </header>
  )
}
