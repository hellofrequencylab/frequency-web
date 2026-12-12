// LIVE-3662: the quiet header over the bare /join (owner 2026-12-12: "keep it simple"). The page renders the site
// shell with chrome={false}, so this is the only chrome: the wordmark home and Log in. One job on the page.
import Image from 'next/image'
import Link from 'next/link'
import type React from 'react'

const WORDMARK = '/brand/frequency/frequency-wordmark.png'

export function JoinBar() {
  return (
    <div className="jb-bar">
      {/* The header's own wordmark treatment (kit-site.css .lg-fx / .lg-sheen): the iridescent sweep on a dark stage. */}
      <Link href="/" className="lg-fx" aria-label="Frequency home">
        <Image className="logo" src={WORDMARK} alt="Frequency Community Collective" width={1920} height={389} sizes="188px" preload />
        <span className="lg-sheen" aria-hidden="true" style={{ '--fq-lg': `url("${WORDMARK}")` } as React.CSSProperties} />
      </Link>
      <Link className="jb-bar-in" href="/sign-in">
        Log in
      </Link>
    </div>
  )
}
