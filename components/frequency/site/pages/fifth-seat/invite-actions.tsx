'use client'

// THE TWO BUTTONS ON A HOLDER'S LINK CARD (LIVE-4601). The one part of the card that needs a browser: the
// clipboard and the share sheet. The card itself, the link and its code are made on the server.
//
// Both buttons act on the person's own device and tell the server nothing. A copy or a share is not
// counted, logged or sent anywhere, so there is nothing here for anyone to be ranked by.

import { useEffect, useState, useSyncExternalStore } from 'react'

type Notice = 'none' | 'copied' | 'copy_failed' | 'share_failed'

/** What the status line says. The copied line is for a screen reader: a sighted person sees the button change. */
const NOTICE: Record<Notice, string> = {
  none: '',
  copied: 'Link copied.',
  copy_failed: 'Copying did not work in this browser. Select the link above and copy it yourself.',
  share_failed: 'Sharing did not work in this browser. Copy the link instead.',
}

/** How long the button says the link was copied. */
const COPIED_MS = 2500

const noopSubscribe = () => () => {}
// The share sheet exists on phones and on a few desktop browsers. The server cannot know which, so it sends
// no Share button, and the browser adds one once it is awake, only where it can share.
const browserCanShare = () => typeof navigator.share === 'function'
const serverCannotShare = () => false

/** Copy with the clipboard, or with the older select-and-copy where the clipboard is closed (some in-app browsers). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const field = document.createElement('textarea')
    field.value = text
    document.body.appendChild(field)
    field.select()
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {
      copied = false
    }
    document.body.removeChild(field)
    return copied
  }
}

export function InviteActions({ url }: { url: string }) {
  const [notice, setNotice] = useState<Notice>('none')
  const canShare = useSyncExternalStore(noopSubscribe, browserCanShare, serverCannotShare)

  // The button goes back to "Copy link" after a moment. A line saying something did not work stays until the next try.
  useEffect(() => {
    const timer = notice === 'copied' ? setTimeout(() => setNotice('none'), COPIED_MS) : null
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [notice])

  async function copy() {
    setNotice((await copyText(url)) ? 'copied' : 'copy_failed')
  }

  async function share() {
    try {
      await navigator.share({ title: 'The Fifth Seat', text: 'Sit next to me.', url })
      setNotice('none')
    } catch (error) {
      // Closing the share sheet is a choice, not a fault.
      if (error instanceof Error && error.name === 'AbortError') return
      setNotice('share_failed')
    }
  }

  const failed = notice === 'copy_failed' || notice === 'share_failed'
  return (
    <>
      <div className="fst-actions">
        <button type="button" className="btn fq-iri-btn" onClick={copy}>
          {notice === 'copied' ? 'Link copied' : 'Copy link'}
        </button>
        {canShare && (
          <button type="button" className="btn btn-ghost" onClick={share}>
            Share
          </button>
        )}
      </div>
      <p className={failed ? 'fst-card-note' : 'sr-only'} role="status">
        {NOTICE[notice]}
      </p>
    </>
  )
}
