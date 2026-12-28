'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { needsLine, spaceInitial } from '@/lib/spaces/email-app-core'
import { Icon } from './icons'
import { useDialogFocusTrap } from '@/components/ui/use-dialog-focus-trap'

// THE SPACE SWITCHER (EMAIL-190, canvas D1 `button.space`, P1 "Switching Space" sheet). The nav foot names the
// Space you are in; with more than one Space it opens the list and jumps to the same place in another Space.
// The list is the Spaces you run (listOperatedSpaces); it never grants access, each page checks again.

export interface SwitchSpace {
  id: string
  slug: string
  name: string
  logoUrl: string | null
}

function Face({ s, small, me }: { s: SwitchSpace; small?: boolean; me?: boolean }) {
  return (
    <span className={`av${small ? ' s' : ''}${me ? ' em-me' : ''}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- a Space's own logo, any host, drawn at 32px */}
      {s.logoUrl ? <img src={s.logoUrl} alt="" /> : spaceInitial(s.name)}
    </span>
  )
}

/** The same place in another Space: /spaces/a/email/results becomes /spaces/b/email/results. */
function sameHere(path: string | null, from: string, to: string): string {
  const prefix = `/spaces/${from}/email`
  return path && path.startsWith(prefix) ? `/spaces/${to}/email${path.slice(prefix.length).split('/').slice(0, 2).join('/')}` : `/spaces/${to}/email`
}

/** Desktop: the nav foot, opening a short menu above itself. */
export function EmailSpaceSwitch({ spaces, needs }: { spaces: SwitchSpace[]; needs: number }) {
  const path = usePathname()
  const [here, ...others] = spaces
  if (!here) return null
  if (others.length === 0) {
    return (
      <div className="space" aria-label={`Space: ${here.name}`}>
        <Face s={here} small me />
        <span className="g">
          <span className="t1 cut">{here.name}</span>
          <span className="t2">{needsLine(needs)}</span>
        </span>
      </div>
    )
  }
  return (
    <details className="em-switch">
      <summary className="space" aria-label={`Switch Space, now on ${here.name}`}>
        <Face s={here} small me />
        <span className="g">
          <span className="t1 cut">{here.name}</span>
          <span className="t2">Switch Space</span>
        </span>
        <Icon name="updown" size="s" />
      </summary>
      <div className="menu" role="list" aria-label="Your Spaces">
        {spaces.map((s, i) => (
          <Link key={s.id} role="listitem" href={sameHere(path, here.slug, s.slug)} aria-current={i === 0 ? 'true' : undefined}>
            <Face s={s} small me={i === 0} />
            <span className="g cut">{s.name}</span>
            {i === 0 && <Icon name="check" size="s" />}
          </Link>
        ))}
      </div>
    </details>
  )
}

/** Phone: the avatar in the page header opens "Your Spaces" as a sheet. */
export function EmailSpaceSheetButton({ spaces, needs }: { spaces: SwitchSpace[]; needs: number }) {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const close = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  useDialogFocusTrap(open, panel)
  const [here, ...others] = spaces
  useEffect(() => {
    if (!open) return
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!here) return null
  if (others.length === 0) {
    return (
      <span className="ib t em-swb" aria-label={`Space: ${here.name}`} role="img">
        <Face s={here} me />
      </span>
    )
  }
  return (
    <>
      <button className="ib t em-swb" type="button" aria-label={`Switch Space, now on ${here.name}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Face s={here} me />
      </button>
      {open && (
        <div className="em-sheet">
          <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />
          <section ref={panel} className="sheet" role="dialog" aria-modal="true" aria-label="Your Spaces">
            <span className="grab" aria-hidden="true" />
            <header className="f sb">
              <h2 className="h2">Your Spaces</h2>
              <button ref={close} className="ib t" type="button" aria-label="Close" onClick={() => setOpen(false)}>
                <Icon name="close" />
              </button>
            </header>
            <div className="rows">
              {spaces.map((s, i) => (
                <Link key={s.id} className="row" href={sameHere(path, here.slug, s.slug)} aria-current={i === 0 ? 'true' : undefined} onClick={() => setOpen(false)}>
                  <Face s={s} me={i === 0} />
                  <span className="g">
                    <span className="t1 cut">{s.name}</span>
                    {i === 0 && <span className="t2">{needsLine(needs)}</span>}
                  </span>
                  {i === 0 && <Icon name="check" />}
                </Link>
              ))}
            </div>
            <div className="em-gap" />
          </section>
        </div>
      )}
    </>
  )
}
