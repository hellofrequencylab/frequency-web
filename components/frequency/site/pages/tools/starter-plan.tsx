'use client'

// THE STARTER PLAN (owner 2026-12-30): the app page's "Try the workflow" box as a worksheet a visitor fills in for their
// own group, event or business. It keeps itself in this browser as they type. "Email me my plan" sends a copy with a
// Keep building link; Keep building carries the answers into the real builder. Prompts: lib/starter-plans/plans.ts.

import { useEffect, useRef, useState, useTransition } from 'react'
import { ArrowRight, Download, Mail } from 'lucide-react'
import { Field, Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { BotCheck } from '@/components/frequency/auth/bot-check'
import { BOT_CHECK_FIELD } from '@/lib/auth/bot-check'
import {
  builderDraft,
  circleBrief,
  cleanAnswers,
  planText,
  progress,
  starterPlan,
  type Answers,
  type Prompt,
  type StarterAppId,
} from '@/lib/starter-plans/plans'
import { answersFromHash } from '@/lib/starter-plans/link'
import { emailStarterPlan } from '@/app/(marketing)/tools/starter-plan-actions'
import css from './sales.module.css'

const storeKey = (app: StarterAppId) => `fq-starter-${app}`
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** Where Keep building goes, after the builder's own draft (when it takes one) is filled in this browser. */
function keepBuildingHref(app: StarterAppId, a: Answers, email: string): string {
  const plan = starterPlan(app)
  if (app === 'circles') {
    const brief = Object.fromEntries(Object.entries(circleBrief(a)).filter(([, v]) => v))
    const next = plan.builder.href + (Object.keys(brief).length ? '?' + new URLSearchParams(brief) : '')
    const q = new URLSearchParams({ next })
    if (email) q.set('email', email)
    return '/sign-in?' + q
  }
  return plan.builder.href
}

function carryIntoBuilder(app: StarterAppId, a: Answers) {
  const carry = builderDraft(app, a)
  if (!carry) return
  const key = `fq-fb-draft-${carry.feature}`
  try {
    const kept = JSON.parse(window.localStorage.getItem(key) ?? '{}') as Record<string, string>
    window.localStorage.setItem(key, JSON.stringify({ ...(kept && typeof kept === 'object' ? kept : {}), ...carry.draft }))
  } catch {
    /* private mode: the builder still opens, empty */
  }
}

function PromptField({ p, value, onChange }: { p: Prompt; value: string; onChange: (v: string) => void }) {
  if (p.kind === 'list') {
    const lines = value.split('\n')
    const count = p.lines ?? 3
    return (
      <fieldset className={css.planList}>
        <legend className="mu-label">{p.label}</legend>
        {Array.from({ length: count }, (_, i) => (
          <Input
            key={i}
            aria-label={`${p.label}, ${i + 1} of ${count}`}
            value={lines[i] ?? ''}
            maxLength={p.max}
            placeholder={p.placeholder}
            onChange={(e) => {
              const next = Array.from({ length: count }, (_, j) => (j === i ? e.currentTarget.value : lines[j] ?? ''))
              onChange(next.join('\n'))
            }}
          />
        ))}
      </fieldset>
    )
  }
  return (
    <Field label={p.label}>
      {p.kind === 'choice' ? (
        <Select variant="seamless" value={value} onChange={(e) => onChange(e.currentTarget.value)}>
          <option value="">Choose one</option>
          {(p.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
      ) : p.kind === 'long' ? (
        <Textarea rows={3} value={value} maxLength={p.max} placeholder={p.placeholder} onChange={(e) => onChange(e.currentTarget.value)} />
      ) : (
        <Input
          type={p.kind === 'date' ? 'date' : p.kind === 'time' ? 'time' : 'text'}
          value={value}
          maxLength={p.kind === 'text' ? p.max : undefined}
          placeholder={p.placeholder}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      )}
    </Field>
  )
}

export function StarterPlan({ app }: { app: StarterAppId }) {
  const plan = starterPlan(app)
  const [answers, setAnswers] = useState<Answers>({})
  const [reopened, setReopened] = useState(false)
  const [asking, setAsking] = useState(false)
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [token, setToken] = useState('')
  const [pending, start] = useTransition()
  const loaded = useRef(false)

  // Pick the plan back up: from the email link's #plan= first, else from this browser.
  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    const fromLink = answersFromHash(window.location.hash)
    let kept: unknown = null
    try {
      kept = JSON.parse(window.localStorage.getItem(storeKey(app)) ?? 'null')
    } catch {
      kept = null
    }
    const next = cleanAnswers(app, fromLink ?? kept)
    if (fromLink) {
      // Keep the answers out of the address bar once they are on the page.
      window.history.replaceState(null, '', window.location.pathname + window.location.search + '#example')
    }
    // Restoring browser-only state after hydration is what this effect is for.
    setAnswers(next)
    setReopened(!!fromLink && Object.keys(next).length > 0)
  }, [app])

  const set = (key: string, v: string) => {
    setAnswers((prev) => {
      const next = { ...prev, [key]: v }
      try {
        window.localStorage.setItem(storeKey(app), JSON.stringify(next))
      } catch {
        /* private mode: the page still works */
      }
      return next
    })
  }

  const clean = cleanAnswers(app, answers)
  const { done, total } = progress(app, clean)
  const text = planText(app, clean)

  const send = () => {
    setError(null)
    if (!EMAIL.test(email.trim())) {
      setError('Enter a full email address.')
      return
    }
    const fd = new FormData()
    fd.set('app', app)
    fd.set('email', email.trim())
    fd.set('answers', JSON.stringify(clean))
    fd.set('company', (document.getElementById(`starter-hp-${app}`) as HTMLInputElement | null)?.value ?? '')
    if (token) fd.set(BOT_CHECK_FIELD, token)
    start(async () => {
      const res = await emailStarterPlan(fd)
      if (res.ok) {
        setSentTo(res.email)
        setAsking(false)
      } else setError(res.error)
    })
  }

  const keepBuilding = () => {
    carryIntoBuilder(app, clean)
    window.location.assign(keepBuildingHref(app, clean, sentTo ?? ''))
  }

  return (
    <div className={css.plan}>
      <div className={css.planHead}>
        <h3>{plan.title}</h3>
        <span role="status">
          {done} of {total} done
        </span>
      </div>
      <progress className={css.planMeter} max={total} value={done} aria-hidden />
      {reopened && <p className={css.note}>Welcome back. Your plan is here, just as you left it.</p>}
      <div className={css.planFields}>
        {plan.prompts.map((p) => (
          <PromptField key={p.key} p={p} value={answers[p.key] ?? ''} onChange={(v) => set(p.key, v)} />
        ))}
      </div>

      {sentTo ? (
        <p className={css.note} role="status">
          Sent to {sentTo}. It has a link that opens this plan again on any device.
        </p>
      ) : asking ? (
        <div className={css.planAsk}>
          <Field label="Your email" error={error ?? undefined}>
            <Input
              type="email"
              autoComplete="email"
              value={email}
              aria-invalid={!!error}
              onChange={(e) => setEmail(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  send()
                }
              }}
            />
          </Field>
          <Input type="text" id={`starter-hp-${app}`} name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className={css.planTrap} />
          <BotCheck onToken={setToken} />
          <button type="button" className="btn hot" onClick={send} disabled={pending}>
            {pending ? 'Sending' : 'Send my plan'} <Mail size={17} aria-hidden />
          </button>
          <p className={css.note}>We will send your plan and a few short notes on building it. Unsubscribe any time.</p>
        </div>
      ) : null}

      <div className={css.ctas}>
        {!sentTo && !asking && (
          <button type="button" className="btn hot" disabled={done === 0} onClick={() => setAsking(true)}>
            Email me my plan <Mail size={17} aria-hidden />
          </button>
        )}
        <button type="button" className={css.link} disabled={done === 0} onClick={keepBuilding}>
          {plan.keepBuilding} <ArrowRight size={17} aria-hidden />
        </button>
        <a className={css.link} href={'data:text/plain;charset=utf-8,' + encodeURIComponent(text)} download={plan.title + '.txt'}>
          Save a copy <Download size={17} aria-hidden />
        </a>
      </div>
    </div>
  )
}
