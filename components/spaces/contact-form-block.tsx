'use client'

import { useRef, useState } from 'react'
import { useRelayDraft } from '@/lib/comms/use-relay-draft'
import { VisitorQuestions, type AnswerSource, type PublicAnswer } from './visitor-questions'
import { Check } from 'lucide-react'
import { Field, Input, Textarea, labelClasses } from '@/components/ui/field'
import { buttonClasses } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Eyebrow } from '@/components/page-editor/blocks/kit'
import { submitContactForm } from '@/app/(main)/spaces/[slug]/contact-form-actions'

// THE CONTACT FORM BLOCK's client island (lead capture, door 6).
//
// Every other entity block is read-only markup; this one holds state and posts. The server side of
// the block (ContentBlockView / the module render) stays a synchronous, hook-free Server Component
// and simply RETURNS this element, so only the form hydrates — the same boundary `recording` and
// `embed` use.
//
// `slug` NULL MEANS PREVIEW, and it is the whole reason this component takes a nullable slug rather
// than being split in two. The operator's edit canvas and the block palette need to show what the
// form LOOKS like without shipping a live form into an editing surface, and a preview that is a
// different component from the real thing is a preview that drifts. So: same markup, same fields,
// inputs disabled, submit does nothing.
//
// The honeypot field is named `company`, matching every other capture door in the repo, and is
// hidden from sight AND from assistive tech (aria-hidden + tabIndex -1) so only a bot fills it.

export interface ContactFormBlockProps {
  /** The Space to write to, resolved server-side in the action. Null renders a dead preview. */
  slug: string | null
  eyebrow?: string
  title?: string
  body?: string
  /** Plain text from the current Space's public FAQ only. */
  answers?: PublicAnswer[]
  /** Who published those answers and the page they are on. */
  answerSource?: AnswerSource
  showPhone?: boolean
  showMessage?: boolean
  messageLabel?: string
  optInLabel?: string
  submitLabel?: string
  successMessage?: string
  /** `house`: drawn inside a house website section (components/sites/house-sections.tsx), which sets the
   *  heading and intro itself, so the form drops its own and wears the theme's card and button. */
  variant?: 'card' | 'house'
  /** A next step offered beside the thank-you (the Space's header button on its website). */
  next?: { label: string; href: string } | null
}

export function ContactFormBlock(props: ContactFormBlockProps) {
  return <ContactForm key={`${props.slug}:${!!props.answers?.length}`} {...props} />
}

function ContactForm({
  slug,
  eyebrow,
  title,
  body,
  answers,
  answerSource,
  showPhone = false,
  showMessage = true,
  messageLabel,
  optInLabel,
  submitLabel,
  successMessage,
  variant = 'card',
  next = null,
}: ContactFormBlockProps) {
  const house = variant === 'house'
  const frame = house ? 'hs-card' : 'rounded-card border border-border bg-surface p-6 sm:p-8'
  const messageBox = useRef<HTMLTextAreaElement>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const draftKey = slug && showMessage && answers?.length ? `concierge:${slug}` : undefined
  const [message, setMessage, clearMessage] = useRelayDraft(draftKey && `${draftKey}:message`)
  const [query, setQuery, clearQuery] = useRelayDraft(draftKey && `${draftKey}:question`)
  // One id per question. Changed words are a new question, or the server would refuse the retry.
  const inquiry = useRef<{ id: string; message: string } | null>(null)
  const [asked, setAsked] = useState(false)
  const [optIn, setOptIn] = useState(false) // NEVER pre-ticked. See the block's field schema.
  const [company, setCompany] = useState('') // honeypot
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)

  const preview = slug === null
  const heading = title?.trim() || 'Get in touch'
  const sendLabel = submitLabel?.trim() || 'Send'
  const thanks = successMessage?.trim() || 'Thanks. Your message is on its way.'
  const consentWords = optInLabel?.trim() || 'Email me about what’s happening'
  const messageWords = messageLabel?.trim() || 'Your message'

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (preview || status === 'loading') return
    setError(null)
    setStatus('loading')
    try {
      if (draftKey && inquiry.current?.message !== message) inquiry.current = { id: crypto.randomUUID(), message }
      const res = await submitContactForm({ slug, name, email, phone, message, optIn, company, inquiryId: inquiry.current?.id })
      if (res.ok) {
        setAsked(!!draftKey && !!message.trim())
        clearMessage()
        clearQuery()
        setStatus('done')
      } else {
        setError(res.error)
        setStatus('idle')
      }
    } catch {
      // A dropped connection or a server error must not leave the button stuck on Sending.
      setError('That did not send. Check your connection and try again.')
      setStatus('idle')
    }
  }

  if (status === 'done') {
    return (
      <div className={`${frame} text-center`} role="status">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-pill bg-success-bg text-success">
          <Check className="h-6 w-6" strokeWidth={2.5} aria-hidden />
        </div>
        <p className="text-body text-text">{thanks}</p>
        {asked && (
          <p className="mt-2 text-body-sm text-muted">
            Your question went to the people who run {answerSource?.name ?? 'this Space'}. A person will reply by email.
          </p>
        )}
        {next && (
          <a
            href={next.href}
            className={house ? 'hs-btn hs-btn-primary' : 'mt-4 inline-block text-body-sm font-semibold text-primary underline'}
            style={house ? { alignSelf: 'center' } : undefined}
          >
            {next.label}
          </a>
        )}
      </div>
    )
  }

  return (
    <div className={frame}>
      {/* The shared Eyebrow atom, not a hand-rolled copy of its look: it carries the `eyebrow` text
          role, so the Space's theme and brand accent reach it exactly as they reach every sibling
          block. Locked by lib/theme/eyebrow-role.test.ts. */}
      {!house && eyebrow?.trim() && <Eyebrow>{eyebrow}</Eyebrow>}
      {!house && (
        <h2 className="font-display text-page-title uppercase tracking-tight text-balance text-text sm:text-display-h3">
          {heading}
        </h2>
      )}
      {!house && body?.trim() && <p className="mt-3 text-body-sm leading-relaxed text-muted">{body}</p>}

      {!preview && showMessage && !!answers?.length && (
        <VisitorQuestions savedQuery={query} onQuery={setQuery} answers={answers} source={answerSource} disabled={status==='loading'} onAsk={question=>{
          setMessage(current=>current.trim() ? current : question)
          messageBox.current?.focus()
        }} hasDraft={!!message.trim()}/>
      )}
      <form onSubmit={onSubmit} className={house ? 'space-y-4' : 'mt-6 space-y-4'}>
        {/* Field wraps exactly one control each (ADR-966 / `pnpm check:labels`), so every input is
            named by its own label rather than by a heading that happens to sit above it. */}
        <Field label="Your name">
          <Input
            className="w-full"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={preview}
            autoComplete="name"
          />
        </Field>
        <Field label="Email">
          <Input
            className="w-full"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={preview}
            autoComplete="email"
          />
        </Field>
        {showPhone && (
          <Field label="Phone">
            <Input
              className="w-full"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={preview}
              autoComplete="tel"
            />
          </Field>
        )}
        {showMessage && (
          <Field label={messageWords}>
            <Textarea
              ref={messageBox}
              className="w-full"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={preview}
            />
          </Field>
        )}

        {/* Honeypot. Hidden from sight and from assistive tech, so only a bot ever fills it. */}
        <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
          <Field label="Company" labelClassName={labelClasses}>
            <Input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
            />
          </Field>
        </div>

        <Checkbox
          checked={optIn}
          onChange={(e) => setOptIn(e.target.checked)}
          disabled={preview}
          label={<span className="text-muted">{consentWords}</span>}
        />

        {error && (
          <p className="text-body-sm text-danger" role="alert">
            {error}
          </p>
        )}

        {/* The send button sits on its own row (LIVE-3386): inline beside the consent checkbox it crowded the label. */}
        <div data-contact-send-row>
          <button
            type="submit"
            disabled={preview || status === 'loading'}
            className={
              house
                ? 'hs-btn hs-btn-primary disabled:opacity-60'
                : buttonClasses('primary', 'lg')
            }
          >
            {status === 'loading' ? 'Sending…' : sendLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
