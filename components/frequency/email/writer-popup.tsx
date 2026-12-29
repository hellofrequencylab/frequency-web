'use client'

import '@/app/themes/active/kit-email'
import '@/app/themes/active/email-pages'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { isError } from '@/lib/action-result'
import { emailTabHref, emailWriteHref } from '@/lib/spaces/email-app-core'
import { openEmailWriterPopup } from '@/lib/spaces/email-writer-popup-actions'
import type { EmailWriterProps } from '@/lib/spaces/email-writer-props'
import { EmailEditorScreen } from './editor'
import { EmailEditorLoading } from './editor-states'
import { EmailSendQueue } from './send-queue'
import { WriterHostProvider } from './writer-host'
import { Icon } from './icons'

// THE CONTACT PANEL'S EMAIL POPUP (EMAIL-244, canvas D3 / D4 / D5 and P3 to P6). The Email app's own writer, the
// same blocks, Style controls, checks and Review and send, drawn in a popup over the contacts instead of on its own
// page. It reads the draft through the same read as /email/write/<id> (lib/spaces/email-writer-props.ts). Close
// keeps the draft in Emails > Drafts (it saves as you type); a send holds for its 10 seconds on this page.

interface Draft {
  slug: string
  id: string
}

type Read = { key: string; props: EmailWriterProps } | { key: string; error: string }

export function EmailWriterPopup({ draft, onClose }: { draft: Draft | null; onClose: () => void }) {
  const key = draft ? `${draft.slug}/${draft.id}` : ''
  const [read, setRead] = useState<Read | null>(null)
  useEffect(() => {
    if (!draft) return
    let live = true
    const k = `${draft.slug}/${draft.id}`
    void openEmailWriterPopup(draft.slug, draft.id).then(
      (res) => {
        if (live) setRead(isError(res) ? { key: k, error: res.error } : { key: k, props: res.data })
      },
      () => {
        if (live) setRead({ key: k, error: 'We could not load this email. Try again in a moment.' })
      },
    )
    return () => {
      live = false
    }
  }, [draft])

  // The page under the popup holds still while it is open.
  useEffect(() => {
    if (!draft) return
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = before
    }
  }, [draft])

  const host = useMemo(() => ({ close: onClose }), [onClose])
  const shown = read && read.key === key ? read : null

  return createPortal(
    <div data-kit="email" className="em-pophost">
      <EmailSendQueue>
        {draft && (
          <div className="em-pop" role="dialog" aria-modal="true" aria-label="Write an email">
            <div className="em app em-popapp" data-theme="commons">
              {!shown ? (
                <EmailEditorLoading />
              ) : 'error' in shown ? (
                <main className="g em-ed em-popfail">
                  <header className="edh">
                    <button className="ib" type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
                    <span className="t1 g">Email</span>
                  </header>
                  <div className="v em-popfailbody">
                    <p className="t1">{shown.error}</p>
                    <p className="t2">
                      You can also <a className="lnk" href={emailWriteHref(draft.slug, { edit: draft.id })}>open it in Email</a>.
                    </p>
                  </div>
                </main>
              ) : (
                <WriterHostProvider value={host}>
                  <EmailEditorScreen key={shown.props.id} {...shown.props} backHref={emailTabHref(shown.props.slug, 'emails')} />
                </WriterHostProvider>
              )}
            </div>
          </div>
        )}
      </EmailSendQueue>
    </div>,
    document.body,
  )
}
