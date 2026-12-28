'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { EMAIL_APP_TABS, emailAppTabOf, emailTabHref, needsLine, type EmailAppTab } from '@/lib/spaces/email-app-core'
import { Icon, type EmailIconName } from './icons'

// THE EMAIL NAV AND THE PHONE TABS (EMAIL-190, canvas D1-D9 `nav.nav`, P1-P11 `nav.bot.tabb`). A layout does not
// re-render on a client move, so the lit row reads the live path here. Class names are the canvas's.

const GLYPH: Record<EmailAppTab, EmailIconName> = {
  home: 'home',
  emails: 'mail',
  sequences: 'sequence',
  audiences: 'people',
  results: 'chart',
  settings: 'gear',
}

export function EmailNavLinks({ slug, needs }: { slug: string; needs: number }) {
  const on = emailAppTabOf(usePathname())
  return (
    <>
      {EMAIL_APP_TABS.map((t) => (
        <Link key={t.key} className={t.key === on ? 'n on' : 'n'} href={emailTabHref(slug, t.key)} aria-current={t.key === on ? 'page' : undefined}>
          <Icon name={GLYPH[t.key]} />
          {t.label}
          {t.key === 'home' && needs > 0 && <b aria-label={needsLine(needs)}>{needs}</b>}
        </Link>
      ))}
    </>
  )
}

export function EmailTabBar({ slug }: { slug: string }) {
  const path = usePathname()
  const query = useSearchParams()
  const on = emailAppTabOf(path)
  // The editor (P3) has its own bottom bar, so the five tabs step aside while writing.
  if (/\/email\/(write|sequences\/[^/]+)(\/|$)/.test(path ?? '')) return null
  // One audience (P10a) or a new one has its own page with its own bottom button.
  if (/\/email\/audiences\/?$/.test(path ?? '') && (query?.get('aud') || query?.get('new'))) return null
  return (
    <nav className="bot tabb em-tabb" aria-label="Email">
      {EMAIL_APP_TABS.filter((t) => t.phone).map((t) => (
        <Link key={t.key} href={emailTabHref(slug, t.key)} className={t.key === on ? 'on' : undefined} aria-current={t.key === on ? 'page' : undefined}>
          <Icon name={GLYPH[t.key]} />
          {t.label}
        </Link>
      ))}
    </nav>
  )
}
