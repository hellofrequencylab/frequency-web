'use client'

import { useEffect, useState } from 'react'

// The door under a Journey or a Practice on a Space website (LIVE-3883). The cached page never reads a cookie, so the
// browser asks the site who is reading (/_s/me, lib/sites/site-visitor.ts). A visitor signs in through the site's own
// log in and lands back on this page; a signed-in member gets the link that opens the piece in their account.
export function SiteJournalDoor({ signInHref, openHref, noun }: { signInHref: string; openHref: string; noun: string }) {
  const [name, setName] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/_s/me', { credentials: 'same-origin', signal: controller.signal, headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { account?: { name?: string } | null } | null) => { if (body?.account?.name) setName(body.account.name) })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  if (name) {
    return (
      <>
        <h2 className="hs-h4">You are signed in, {name}</h2>
        <p className="text-body-sm text-muted">This {noun} is kept in your account, with your place saved as you go.</p>
        <a href={openHref} className="hs-btn hs-btn-primary">Start this {noun}</a>
      </>
    )
  }
  return (
    <>
      <h2 className="hs-h4">Start this {noun}</h2>
      <p className="text-body-sm text-muted">It is free to begin. Sign in and we bring you straight back here.</p>
      <a href={signInHref} className="hs-btn hs-btn-primary">Sign in to start</a>
    </>
  )
}
