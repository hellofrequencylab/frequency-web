'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { pickSpaceEmailAudience, startSpaceEmail } from '@/lib/spaces/email-editor-actions'
import { emailWriteHref, emailTabHref } from '@/lib/spaces/email-app-core'
import type { EmailStartKind } from '@/lib/spaces/email-starts'
import { EmailRetry } from './retry'
import { Icon } from './icons'

// THE EDITOR'S OTHER STATES (EMAIL-192, canvas D3 / P3 "Opening an email" and "This email will not open"), and the
// new-email door that makes a draft in the browser, then opens it.

/** D3 / P3 "Opening an email": the editor's shape in skeletons. */
export function EmailEditorLoading() {
  return (
    <>
      <main className="g em-ed em-donly" aria-busy="true">
        <header className="edh">
          <span className="ib"><Icon name="back" /></span>
          <div className="g v em-g12"><span className="sk em-skt" /><span className="sk em-sks" /></div>
        </header>
        <div className="f em-edrow">
          <div className="stage em-stage">
            <div className="mail">
              <div className="mb">
                <span className="sk em-skwm" /><span className="sk em-skh" /><span className="sk em-w100" /><span className="sk em-w94" /><span className="sk em-w60" /><span className="sk em-skimg" />
              </div>
            </div>
          </div>
          <aside className="side em-skside"><span className="sk em-w90" /><span className="sk em-w70" /><span className="sk em-w80" /><span className="sk em-w60" /><span className="sk em-w85" /></aside>
        </div>
      </main>
      <main className="ph em-ph em-ponly">
        <header className="bar"><span className="ib t"><Icon name="back" /></span><div className="g"><h1 className="em-m0" aria-label="Opening your email"><span className="sk em-w60 em-sk14" /></h1></div></header>
        <div className="body em-pskel" aria-busy="true">
          <span className="sk em-w80 em-sk14" /><span className="sk em-w64 em-sk14" /><span className="sk em-w72 em-sk14" /><div className="em-h12" />
          <span className="sk em-skpwm" /><span className="sk em-w84 em-skph" /><span className="sk em-w100 em-sk14" /><span className="sk em-w92 em-sk14" /><span className="sk em-w50 em-sk14" /><span className="sk em-skpimg" />
        </div>
      </main>
    </>
  )
}

function FailedCard({ phone, onRetry }: { phone: boolean; onRetry?: () => void }) {
  return (
    <section className={phone ? 'card' : 'card em-failc'}>
      <div className={phone ? 'v em-fail em-pfailp' : 'v em-fail'}>
        <span className="ic em-failic"><Icon name="alert" /></span>
        <h2 className="h2 em-mt8">We could not load this email</h2>
        <p className="em-mw420">Nothing was lost and nothing was sent. Check your connection, then try again.</p>
        <div className="f w em-failb">{onRetry ? <button className="btn ink" type="button" onClick={onRetry}><Icon name="refresh" />Try again</button> : <EmailRetry />}</div>
      </div>
    </section>
  )
}

/** D3 / P3 "This email will not open". */
export function EmailEditorFailed({ backHref, onRetry }: { backHref: string; onRetry?: () => void }) {
  return (
    <>
      <main className="g em-ed em-donly">
        <header className="edh"><Link className="ib" href={backHref} aria-label="Back to emails"><Icon name="back" /></Link><span className="t1 g">Email</span></header>
        <div className="stage em-stagec"><FailedCard phone={false} onRetry={onRetry} /></div>
      </main>
      <main className="ph em-ph em-ponly">
        <header className="bar"><Link className="ib t" href={backHref} aria-label="Back"><Icon name="back" /></Link><div className="g"><h1 className="t1 cut em-pedt">Email</h1></div></header>
        <div className="body em-pfailb"><FailedCard phone onRetry={onRetry} /></div>
      </main>
    </>
  )
}

/** New email: make the draft once, then open it. A failure says so and offers Try again. */
export function EmailEditorStart({ spaceId, slug, start, to = null }: { spaceId: string; slug: string; start: EmailStartKind | null; to?: string | null }) {
  const router = useRouter()
  const [failed, setFailed] = useState(false)
  const [round, setRound] = useState(0)
  const made = useRef(-1)
  useEffect(() => {
    if (made.current === round) return
    made.current = round
    void startSpaceEmail(spaceId, start).then(async (res) => {
      if ('error' in res) return setFailed(true)
      // A list that is not this Space's is refused on the server; the email still opens, to the usual list.
      if (to) await pickSpaceEmailAudience(spaceId, res.data.id, to).catch(() => null)
      router.replace(emailWriteHref(slug, { edit: res.data.id }))
    })
  }, [spaceId, slug, start, to, router, round])
  if (failed) return <EmailEditorFailed backHref={emailTabHref(slug, 'emails')} onRetry={() => { setFailed(false); setRound((r) => r + 1) }} />
  return <EmailEditorLoading />
}
