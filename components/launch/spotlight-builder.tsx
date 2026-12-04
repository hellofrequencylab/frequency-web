'use client'

// THE LAUNCH SPOTLIGHT BUILDER (LIVE-3104): the first stage of /launch/step/spotlight, before anything is published.
// One question per card (name, one line, a link), a review card that publishes, and the Spotlight drawn on a phone
// beside it, filling in as they type. It is one real form posting to the same publishSpotlightFormAction as before,
// so nothing changes underneath: a visitor who is signed out is still held in the launch cookie and asked for an
// account only at Publish (owner 2026-11-13). Typed answers stay in this browser until then, so a person who pauses
// comes back to what they wrote. Styles: the builder family's cs- and fb- classes plus spotlight-builder.css.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { FqIcon } from '@/components/frequency/icon'
import { Input, Textarea } from '@/components/ui/field'
import { SpotlightPreview } from '@/components/frequency/site/pages/feature-builder/spotlight-preview'
import { publishSpotlightFormAction } from '@/lib/launch/actions'
import { slugify } from '@/lib/utils'
import '../frequency/site/pages/create-space/create-space.css'
import '../frequency/site/pages/feature-builder/feature-studio.css'
import './spotlight-builder.css'

type Key = 'name' | 'line' | 'link'
type Draft = Record<Key, string>

const STORE = 'fq-launch-spotlight'
const MAX: Record<Key, number> = { name: 80, line: 300, link: 300 }

const STEPS: readonly { key: Key | 'review'; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'line', label: 'About' },
  { key: 'link', label: 'Link' },
  { key: 'review', label: 'Go live' },
]

const LINE_STARTERS = ['I teach yoga and run a weekly sunrise class.', 'Ceramic artist. Wheel classes on weekends.', 'Coach for new parents. Free first call.']

const ERRORS: Readonly<Record<string, string>> = {
  name: 'Add the name people know you by.',
  line: 'Add one line about what you do, in your own words.',
  retry: 'We could not publish that. Try again.',
}

/** Where the page opens: on the question a refused publish named, on the review when the answers are already there. */
function firstStep(errorCode: string | undefined, d: Draft): number {
  if (errorCode === 'name') return 0
  if (errorCode === 'line') return 1
  if (errorCode) return 3
  return d.name.trim() && d.line.trim() ? 3 : 0
}

function readStored(): Partial<Draft> | null {
  try {
    const raw = window.localStorage.getItem(STORE)
    const v = raw ? (JSON.parse(raw) as Record<string, unknown>) : null
    if (!v) return null
    const pick = (k: Key) => (typeof v[k] === 'string' ? (v[k] as string).slice(0, MAX[k]) : '')
    return { name: pick('name'), line: pick('line'), link: pick('link') }
  } catch {
    return null
  }
}

function PublishButton() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" className="cs-next fb-wide" disabled={pending}>
      {pending ? 'Publishing...' : 'Publish my Spotlight'} <FqIcon name="arrow" />
    </button>
  )
}

export function SpotlightBuilder({ answers, errorCode, signedIn, notice }: { answers: Partial<Draft> | null; errorCode?: string; signedIn: boolean; notice?: ReactNode }) {
  const seeded: Draft = { name: answers?.name ?? '', line: answers?.line ?? '', link: answers?.link ?? '' }
  const [draft, setDraft] = useState<Draft>(seeded)
  const [step, setStep] = useState(() => firstStep(errorCode, seeded))
  const [error, setError] = useState<string | undefined>(errorCode ? ERRORS[errorCode] : undefined)
  const cardRef = useRef<HTMLDivElement>(null)
  const restored = useRef(false)

  // A visitor who typed here before and left comes back to their words. What the server already holds wins.
  useEffect(() => {
    if (restored.current) return
    restored.current = true
    if (seeded.name || seeded.line || seeded.link) return
    const stored = readStored()
    // Restoring browser-only state after hydration is the one setState an effect is for here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stored) setDraft((d) => ({ name: stored.name || d.name, line: stored.line || d.line, link: stored.link || d.link }))
  }, [seeded.name, seeded.line, seeded.link])

  const edit = (key: Key, value: string) => {
    setError(undefined)
    setDraft((d) => {
      const next = { ...d, [key]: value.slice(0, MAX[key]) }
      try { window.localStorage.setItem(STORE, JSON.stringify(next)) } catch { /* private mode: the page still works */ }
      return next
    })
  }

  const focusCard = () => window.setTimeout(() => cardRef.current?.querySelector<HTMLElement>('input,textarea,.cs-next')?.focus({ preventScroll: true }), 60)
  const go = (to: number) => { setError(undefined); setStep(to); focusCard() }
  const current = STEPS[step]!
  const ready = current.key === 'review' || current.key === 'link' || draft[current.key].trim().length > 0
  const onEnter = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey) return
    e.preventDefault()
    if (ready) go(step + 1)
  }
  const handle = slugify(draft.name).slice(0, 32).replace(/-+$/g, '') || 'you'

  return (
    <section className="lb-wrap" aria-labelledby="lb-h">
      <form action={publishSpotlightFormAction} className="lb-col" onSubmit={() => { try { window.localStorage.removeItem(STORE) } catch { /* nothing kept */ } }}>
        <input type="hidden" name="name" value={draft.name} />
        <input type="hidden" name="line" value={draft.line} />
        <input type="hidden" name="link" value={draft.link} />

        <ol className="fb-steps" aria-label="Steps" style={{ '--fb-n': STEPS.length } as CSSProperties}>
          {STEPS.map((s, i) => (
            <li key={s.key} className="fb-step" data-state={i < step ? 'done' : i === step ? 'now' : 'off'} aria-current={i === step ? 'step' : undefined}>
              <span className="fb-step-bar" aria-hidden="true" />
              <span className="fb-step-l"><span className="fb-step-dot">{i < step ? <FqIcon name="check" size={10} /> : i + 1}</span>{s.label}</span>
            </li>
          ))}
        </ol>

        <div ref={cardRef} className="lb-slot">
          {current.key === 'name' ? (
            <div className="cs-card fb-card" key="name">
              <div className="cs-card-head">
                <span className="cs-card-eyebrow">Question 1 of 3</span>
                <h2 id="lb-h" className="cs-card-h">What do people <em>call you?</em></h2>
                <p className="cs-fine">Your name, or the name of your business. It goes at the top of your page.</p>
              </div>
              <label className="cs-field fb-field" htmlFor="lb-name">
                <span>Your name or your business</span>
                <Input variant="seamless" id="lb-name" value={draft.name} maxLength={MAX.name} placeholder="Sam Rivera, or Salt and Clay Studio" autoComplete="organization" onChange={(e) => edit('name', e.target.value)} onKeyDown={onEnter} aria-invalid={!!error} autoFocus={!!errorCode} />
              </label>
              {error ? <p className="cs-alert" role="alert">{error}</p> : null}
              <div className="cs-foot">
                <button type="button" className="cs-next" disabled={!ready} onClick={() => go(1)}>Next <FqIcon name="arrow" /></button>
              </div>
            </div>
          ) : null}

          {current.key === 'line' ? (
            <div className="cs-card fb-card" key="line">
              <div className="cs-card-head">
                <span className="cs-card-eyebrow">Question 2 of 3</span>
                <h2 id="lb-h" className="cs-card-h">Say what you do in <em>one line.</em></h2>
                <p className="cs-fine">Write it the way you would say it to a friend.</p>
              </div>
              <label className="cs-field fb-field" htmlFor="lb-line">
                <span>One line about what you do</span>
                <Textarea variant="seamless" id="lb-line" className="cs-offer" rows={3} value={draft.line} maxLength={MAX.line} placeholder="Yoga teacher in Encinitas. Sunrise classes on the beach." onChange={(e) => edit('line', e.target.value)} onKeyDown={onEnter} aria-invalid={!!error} aria-describedby="lb-line-count" />
              </label>
              <div className="lb-row">
                <div className="cs-chips fb-chips" aria-label="Starters">
                  {LINE_STARTERS.map((x) => <button key={x} type="button" className="cs-chip-btn" onClick={() => edit('line', x)}>{x}</button>)}
                </div>
                <span id="lb-line-count" className="cs-fine lb-count">{draft.line.length}/{MAX.line}</span>
              </div>
              {error ? <p className="cs-alert" role="alert">{error}</p> : null}
              <div className="cs-foot cs-foot-between">
                <button type="button" className="cs-later" onClick={() => go(0)}>Back</button>
                <button type="button" className="cs-next" disabled={!ready} onClick={() => go(2)}>Next <FqIcon name="arrow" /></button>
              </div>
            </div>
          ) : null}

          {current.key === 'link' ? (
            <div className="cs-card fb-card" key="link">
              <div className="cs-card-head">
                <span className="cs-card-eyebrow">Question 3 of 3</span>
                <h2 id="lb-h" className="cs-card-h">Where should people <em>go next?</em></h2>
                <p className="cs-fine">Your booking page, your shop, your Instagram. Skip it if you like; you can add links any time.</p>
              </div>
              <label className="cs-field fb-field" htmlFor="lb-link">
                <span>Your main link <i>(optional)</i></span>
                <Input variant="seamless" id="lb-link" type="url" inputMode="url" value={draft.link} maxLength={MAX.link} placeholder="instagram.com/you" autoComplete="url" onChange={(e) => edit('link', e.target.value)} onKeyDown={onEnter} />
              </label>
              <div className="cs-foot cs-foot-between">
                <button type="button" className="cs-later" onClick={() => go(1)}>Back</button>
                <button type="button" className="cs-next" onClick={() => go(3)}>{draft.link.trim() ? 'Next' : 'Skip for now'} <FqIcon name="arrow" /></button>
              </div>
            </div>
          ) : null}

          {current.key === 'review' ? (
            <div className="cs-card fb-card" key="review">
              <div className="cs-card-head">
                <span className="cs-card-eyebrow">Last step</span>
                <h2 id="lb-h" className="cs-card-h">Looking good. <em>Go live?</em></h2>
                <p className="cs-fine">{signedIn ? 'It goes live on your account right away. Change anything later.' : 'Free, no card. You make an account on the next screen so your Spotlight has a home.'}</p>
              </div>
              <dl className="lb-review">
                {(['name', 'line', 'link'] as const).map((k, i) => (
                  <div key={k} className="lb-review-row">
                    <dt>{k === 'name' ? 'Name' : k === 'line' ? 'About' : 'Link'}</dt>
                    <dd className={draft[k].trim() ? undefined : 'lb-empty'}>{draft[k].trim() || (k === 'link' ? 'None yet' : 'Missing')}</dd>
                    <button type="button" className="cs-later" onClick={() => go(i)} aria-label={`Change your ${k === 'line' ? 'line' : k}`}>Change</button>
                  </div>
                ))}
              </dl>
              {error ? <p className="cs-alert" role="alert">{error}</p> : null}
              {notice}
              <PublishButton />
              <div className="cs-foot cs-foot-between">
                <button type="button" className="cs-later" onClick={() => go(2)}>Back</button>
                <span className="cs-fine">Up next, if you want them: your Space, a website and email.</span>
              </div>
            </div>
          ) : null}
        </div>
      </form>

      <div className="fb-preview lb-preview" aria-label="Preview of your Spotlight">
        <div className="fb-glow" aria-hidden="true" />
        <SpotlightPreview name={draft.name} line={draft.line} link={draft.link} address={`frequencylocal.com/spaces/${handle}`} />
        <span className="fb-draft-badge"><span className="cs-dot" />Draft, only you can see this</span>
      </div>
    </section>
  )
}
