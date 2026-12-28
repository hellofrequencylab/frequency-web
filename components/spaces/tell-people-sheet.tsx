'use client'

import '@/app/themes/active/kit-email'
import '@/app/themes/active/email-pages'
import { useEffect, useEffectEvent, useId, useRef, useState, useTransition } from 'react'
import { isError } from '@/lib/action-result'
import { cancelScheduledSpaceCampaign, createSpaceCampaign, scheduleSpaceCampaign } from '@/lib/spaces/campaigns-actions'
import { createWallPost } from '@/app/(main)/spaces/[slug]/(profile)/community/actions'
import { writeTellPeopleNote } from '@/lib/spaces/tell-people-actions'
import type { TellPeoplePlan } from '@/lib/spaces/tell-people-rules'
import { useDialogFocusTrap } from '@/components/ui/use-dialog-focus-trap'
import { Icon } from '@/components/frequency/email/icons'
import { KitInput, KitTextarea } from '@/components/frequency/email/kit-field'

// TELL YOUR PEOPLE (EMAIL-144, EMAIL-145, EMAIL-149; EMAIL-220 draws it in the email kit: canvas S3, S3a scheduled
// with undo, S3b nobody yet, S3c product, S3d Vera writing, S3e did not go through). When a Space's event or product
// is live, its host gets one bottom sheet: a short note already written, an email to everyone who said yes to
// hearing from them (scheduled for a good morning), the same words as a post on their page, and the link to copy.
// One button does it. "Not now" closes it for this item on this device. People who unsubscribed, bounced or marked
// the Space as spam are never counted or emailed (the count is the campaign's own audience). Kit class names from
// the canvas, under [data-kit="email"]; 44px targets, no hex, no em dashes.

const seenKey = (itemId: string) => `frequency.tellPeople.${itemId}`

function readSeen(itemId: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(itemId)) !== null
  } catch {
    return false
  }
}

function markSeen(itemId: string, value: 'done' | 'dismissed') {
  try {
    window.localStorage.setItem(seenKey(itemId), value)
  } catch {
    // Blocked storage: the sheet may open once more on a later visit. Harmless.
  }
}

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`

type Done = { campaignId: string | null; emailed: boolean; posted: boolean; undone: boolean }

/** `autoOpen` false keeps the sheet behind its button (a product opens on its own only right after it is added). */
export function TellPeopleSheet({ plan, autoOpen = true }: { plan: TellPeoplePlan; autoOpen?: boolean }) {
  const titleId = useId()
  const panel = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [subject, setSubject] = useState(plan.subject)
  const [body, setBody] = useState(plan.body)
  const [email, setEmail] = useState(plan.count > 0)
  const [post, setPost] = useState(true)
  const [copied, setCopied] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [pending, start] = useTransition()
  useDialogFocusTrap(open, panel)
  // VERA WRITES THE NOTE (EMAIL-149, screen S3d): asked once, the first time the sheet opens. The plain note
  // shows meanwhile, and Vera's words replace it only if the host has not started changing it.
  const [writing, setWriting] = useState(false)
  const [asked, setAsked] = useState(false)
  const touched = useRef(false)

  function openSheet() {
    setOpen(true)
    if (!plan.vera || asked) return
    setAsked(true)
    setWriting(true)
    writeTellPeopleNote(plan.spaceId, plan.kind, plan.itemId)
      .then((res) => {
        if (isError(res)) return
        if (touched.current) return
        setSubject(res.data.subject)
        setBody(res.data.body)
      })
      .catch(() => {})
      .finally(() => setWriting(false))
  }

  // Opens on its own once per item per device; the button opens it any time.
  const openOnItsOwn = useEffectEvent(() => openSheet())
  useEffect(() => {
    if (!autoOpen || readSeen(plan.itemId)) return
    const t = window.setTimeout(() => openOnItsOwn(), 400)
    return () => window.clearTimeout(t)
  }, [autoOpen, plan.itemId])

  function close() {
    if (!done) markSeen(plan.itemId, 'dismissed')
    setOpen(false)
  }
  const onEscape = useEffectEvent(() => close())
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onEscape() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])

  async function copy() {
    try {
      await navigator.clipboard.writeText(plan.url)
      setCopied(true)
    } catch {
      setError('Could not copy. Press and hold the link to copy it.')
    }
  }

  function go() {
    setError(null)
    setFailed(false)
    start(async () => {
      let campaignId: string | null = null
      if (email && plan.count > 0 && plan.sendAt) {
        const created = await createSpaceCampaign(plan.spaceId, plan.spaceSlug, { subject, body })
        if (isError(created)) {
          setFailed(true)
          return setError(created.error)
        }
        const scheduled = await scheduleSpaceCampaign(plan.spaceId, plan.spaceSlug, created.data.id, plan.sendAt, {})
        if (isError(scheduled)) {
          setFailed(true)
          return setError(`${scheduled.error} Your note is saved as a draft under Email.`)
        }
        campaignId = created.data.id
      }
      let posted = false
      if (post) {
        const res = await createWallPost({ spaceId: plan.spaceId, slug: plan.spaceSlug, body: `${subject}\n\n${body}`, kind: 'announcement' })
        if (isError(res)) {
          setFailed(true)
          return setError(campaignId ? `The email is set. The post did not go up: ${res.error}` : res.error)
        }
        posted = true
      }
      markSeen(plan.itemId, 'done')
      setDone({ campaignId, emailed: Boolean(campaignId), posted, undone: false })
    })
  }

  // S3a: Undo takes the scheduled email back to a draft (the post stays; it can be deleted from the page).
  function undo() {
    const id = done?.campaignId
    if (!done || !id) return
    start(async () => {
      const res = await cancelScheduledSpaceCampaign(plan.spaceId, plan.spaceSlug, id)
      if (isError(res)) return setError(res.error)
      setDone({ ...done, undone: true })
    })
  }

  const emailing = email && plan.count > 0
  const primary = emailing
    ? `Schedule ${plan.buttonWhen}, to ${people(plan.count)}`
    : post
      ? 'Post on my page'
      : null

  return (
    <div data-kit="email" className="em-tell">
      <button className="btn em-tellbtn" type="button" onClick={openSheet}>
        <Icon name="send" />
        Tell your people
      </button>
      {open && (
        <div className="em em-sheet em-tellsheet">
          <div className="scrim" onClick={close} />
          <section ref={panel} className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
            <span className="grab" />
            <header className="f sb em-tellh">
              <h2 className="h2 em-tellh2" id={titleId}>{done ? 'Done' : `Your ${plan.kind} is live. Tell your people?`}</h2>
              <button className="ib t" type="button" aria-label="Close" onClick={close}><Icon name="close" /></button>
            </header>
            {done ? (
              <div className="v em-tellb">
                <ul className="rows">
                  {done.emailed && (
                    <li className="f em-tellrow">
                      <span className="ic on"><Icon name={done.undone ? 'undo' : 'check'} /></span>
                      <span className="g"><span className="t1 em-blk2">{done.undone ? 'Email moved back to drafts' : `Email to ${people(plan.count)}`}</span><span className="t2 em-blk2">{done.undone ? 'Nothing goes out. It waits under Email.' : `Goes ${plan.sendLabel}`}</span></span>
                    </li>
                  )}
                  {done.posted && (
                    <li className="f em-tellrow">
                      <span className="ic on"><Icon name="check" /></span>
                      <span className="g"><span className="t1 em-blk2">On your page now</span><span className="t2 em-blk2">Anyone can see it and say yes</span></span>
                    </li>
                  )}
                  {copied && (
                    <li className="f em-tellrow">
                      <span className="ic on"><Icon name="check" /></span>
                      <span className="g"><span className="t1 em-blk2">Link copied</span><span className="t2 em-blk2">Ready to paste</span></span>
                    </li>
                  )}
                  {!done.emailed && !done.posted && !copied && <li className="t2 em-tellrow">Nothing to send yet.</li>}
                </ul>
                {error && <p className="t2 em-rerr" role="alert">{error}</p>}
                <p className="t2">You can change or cancel the email under Email before it goes.</p>
                <button className="btn ink lg full" type="button" onClick={() => setOpen(false)}>Done</button>
                {done.emailed && !done.undone && (
                  <div className="toast em-telltoast" role="status">
                    <Icon name="clock" />
                    <span>Set for {plan.sendLabel}</span>
                    <button type="button" disabled={pending} onClick={undo}>Undo</button>
                  </div>
                )}
              </div>
            ) : (
              <div className="v em-tellb">
                {failed && (
                  <p className="note bad" role="alert">
                    <Icon name="alert" />
                    <span className="g"><b>That did not go through.</b> Your {plan.kind} is still live, and your words are safe. {error}</span>
                  </p>
                )}
                {editing ? (
                  <div className="v em-g12">
                    <label className="v em-g6">
                      <span className="lab">Subject</span>
                      <KitInput className="in" value={subject} maxLength={150} onChange={(e) => { touched.current = true; setSubject(e.target.value) }} />
                    </label>
                    <label className="v em-g6">
                      <span className="lab">Note</span>
                      <KitTextarea className="in em-telltext" rows={6} value={body} onChange={(e) => { touched.current = true; setBody(e.target.value) }} />
                    </label>
                    <div className="f"><button className="btn" type="button" onClick={() => setEditing(false)}>Looks good</button></div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="sand f em-tellnote"
                    aria-busy={writing}
                    onClick={() => { touched.current = true; setEditing(true) }}
                  >
                    {writing && <span className="orb s" aria-hidden="true" />}
                    <span className="g">
                      <span className="t1 cut em-blk2">{writing ? 'Vera is writing' : subject}</span>
                      <span className="t2 em-blk2 em-tellclip">{writing ? 'Your note shows here in a moment.' : body.split('\n')[0]}</span>
                    </span>
                    <span className="lnk em-telledit">Edit</span>
                  </button>
                )}

                {plan.count === 0 && (
                  <p className="note">
                    <Icon name="people" />
                    <span className="g"><b>Nobody has said yes to email yet.</b> Share the link, and everyone who comes can join your list.</span>
                  </p>
                )}

                <ul className="rows">
                  {plan.count > 0 && (
                    <li className="f em-tellrow">
                      <span className="ic"><Icon name="mail" /></span>
                      <span className="g"><span className="t1 em-blk2">Email, {people(plan.count)}</span><span className="t2 em-blk2">Everyone who said yes to hearing from you. {plan.sendLabel}</span></span>
                      <button className={email ? 'sw on lk' : 'sw lk'} type="button" role="switch" aria-checked={email} aria-label="Email" onClick={() => setEmail(!email)} />
                    </li>
                  )}
                  <li className="f em-tellrow">
                    <span className="ic"><Icon name="doc" /></span>
                    <span className="g"><span className="t1 em-blk2">Post on your page</span><span className="t2 em-blk2">{writing ? 'Ready when the words are' : 'The same words, right away'}</span></span>
                    <button className={post ? 'sw on lk' : 'sw lk'} type="button" role="switch" aria-checked={post} aria-label="Post on your page" onClick={() => setPost(!post)} />
                  </li>
                  <li className="f em-tellrow">
                    <span className="ic"><Icon name="link" /></span>
                    <span className="g"><span className="t1 em-blk2">Link</span><span className="t2 em-blk2">For Instagram, or the front desk</span></span>
                    <button className="btn" type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
                  </li>
                </ul>

                {error && !failed && <p className="t2 em-rerr" role="alert">{error}</p>}

                {primary && (
                  <button className="btn ink lg full" type="button" disabled={pending || writing || !subject.trim() || !body.trim()} onClick={go}>
                    {pending ? 'Setting it up' : failed ? 'Try again' : primary}
                  </button>
                )}
                <button className="btn txt full" type="button" disabled={pending} onClick={close}>Not now</button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
