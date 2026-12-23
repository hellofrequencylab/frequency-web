import type { ReactNode } from 'react'
import Link from 'next/link'
import '@/app/(brief)/build/_library/library.css'

// The /build library's Stage chrome (LIVE-3691): header, footer, and the panel used by the locked screen and
// the invite landing. Server components; the sheet is scoped under .bl-root and only /build loads it.

export const BUILD_CONTACT = 'mailto:hello@frequencylocal.com?subject=Frequency%20library%20access'

export function BuildShell({ children, signedIn, isStaff = false, bare = false }: { children: ReactNode; signedIn: boolean; isStaff?: boolean; bare?: boolean }) {
  // bare: inside the marketing shell (/build/lab, /build/facilities), which brings its own header and footer.
  if (bare) return <div className="bl-root bl-bare" data-theme="stage"><div className="bl-wrap">{children}</div></div>
  return (
    <div className="bl-root" data-theme="stage">
      <div className="bl-aura" aria-hidden="true" />
      <header className="bl-nav">
        <Link href="/" aria-label="Frequency home">
          {/* eslint-disable-next-line @next/next/no-img-element -- the wordmark is inverted by a CSS filter */}
          <img className="bl-logo" src="/brand/frequency/frequency-wordmark.png" alt="Frequency Community Collective" width={1920} height={389} />
        </Link>
        <nav className="bl-nav-r" aria-label="Library">
          <Link className="bl-link" href="/build">Library</Link>
          {isStaff && <Link className="bl-link" href="/admin/build-access">Manage access</Link>}
          {signedIn ? (
            <a className="bl-btn bl-iri" href={BUILD_CONTACT}>Talk to us</a>
          ) : (
            <Link className="bl-btn bl-iri" href="/sign-in?next=%2Fbuild">Sign in</Link>
          )}
        </nav>
      </header>
      <main id="main" className="bl-wrap">{children}</main>
      <footer className="bl-foot">
        <div className="bl-wrap">
          <span>© 2026 Frequency Community Collective</span>
          <span><Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link></span>
          <em>Your people stay yours.</em>
        </div>
      </footer>
    </div>
  )
}

export function BuildPanel({ tag, title, soft, children, actions }: { tag: string; title: string; soft?: string; children: ReactNode; actions: ReactNode }) {
  return (
    <section className="bl-panel">
      <div className="bl-aura" aria-hidden="true" />
      <span className="bl-tag">{tag}</span>
      <h1>
        {title}
        {soft && <> <em className="bl-iri-text">{soft}</em></>}
      </h1>
      {children}
      <div className="bl-acts">{actions}</div>
    </section>
  )
}

/** What a viewer without access sees in place of a gated /build page. */
export function BuildLocked({ signedIn, next, bare = false, restricted = false }: { signedIn: boolean; next: string; restricted?: boolean; bare?: boolean }) {
  return (
    <BuildShell signedIn={signedIn} bare={bare}>
      <BuildPanel
        tag="Frequency library"
        title={restricted ? 'Private' : 'This page opens'}
        soft={restricted ? 'page' : 'with a link.'}
        actions={
          signedIn ? (
            <>
              <a className="bl-btn bl-iri" href={BUILD_CONTACT}>{restricted ? 'Request access' : 'Ask for a link'}</a>
              <Link className="bl-btn bl-ghost" href="/build">See what you can open</Link>
            </>
          ) : (
            <>
              <Link className="bl-btn bl-iri" href={`/sign-in?next=${encodeURIComponent(next)}`}>Sign in</Link>
              <a className="bl-btn bl-ghost" href={BUILD_CONTACT}>{restricted ? 'Request access' : 'Ask for a link'}</a>
            </>
          )
        }
      >
        <p>
          {restricted ? (signedIn
            ? 'Ask an admin to approve your Frequency account. Include your @handle and the page you need.'
            : 'Sign in with the Frequency account approved for this page. A shared link alone won’t open it.'
          ) : signedIn
            ? 'Your account does not hold this one yet. Open the invite link you were sent, or ask us for one.'
            : 'Sign in first. If you were sent an invite link, open it again after you sign in and the page is yours.'}
        </p>
      </BuildPanel>
    </BuildShell>
  )
}
