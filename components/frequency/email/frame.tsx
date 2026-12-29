import Image from 'next/image'
import Link from 'next/link'
import { emailAppHref } from '@/lib/spaces/email-app-core'
import { Icon, type EmailIconName } from './icons'
import { Suspense } from 'react'
import { EmailNavLinks, EmailTabBar } from './frame-nav'
import { EmailSpaceSwitch, type SwitchSpace } from './space-switch'
import { EmailSendQueue } from './send-queue'

// THE EMAIL APP FRAME (EMAIL-190, canvas C02 "Frame", every D screen's `.em.app`). Email is its own full-screen
// app: the Frequency icon rail, the Email nav with the Home count and the Space switcher, then the page's own
// `main`. On a phone the rail and nav give way to the page's phone header and five tabs along the bottom
// (P1-P11). Class names are the canvas's, styled by kit-email.css; email-pages.css holds what it drew inline.

// The rail names its places the way the Space menu does (owner 2026-12-29, card "A. Your people block under Home"):
// Home, then the people block (Email, Messages, Contacts), then Calendar and Money. Messages keeps its key.
const RAIL: { key: string; label: string; icon: EmailIconName; href: (slug: string) => string }[] = [
  { key: 'overview', label: 'Home', icon: 'home', href: (s) => `/spaces/${s}/manage` },
  { key: 'email', label: 'Email', icon: 'send', href: (s) => emailAppHref(s) },
  { key: 'conversations', label: 'Messages', icon: 'chat', href: (s) => `/spaces/${s}/email/messages` },
  { key: 'contacts', label: 'Contacts', icon: 'people', href: (s) => `/spaces/${s}/manage?section=resonance` },
  { key: 'events', label: 'Calendar', icon: 'calendar', href: (s) => `/spaces/${s}/settings/calendar` },
  { key: 'memberships', label: 'Money', icon: 'card', href: (s) => `/spaces/${s}/settings/offerings` },
]

export function EmailFrame({ slug, spaces, needs, children }: { slug: string; spaces: SwitchSpace[]; needs: number; children: React.ReactNode }) {
  return (
    <div data-kit="email" className="em-root">
      <div className="em app" data-theme="commons">
        <nav className="rail" aria-label="Frequency">
          <Link href={`/spaces/${slug}/manage`} aria-label="Frequency overview" className="em-logo">
            <Image className="logo" src="/brand/frequency/frequency-icon-round.png" alt="" width={36} height={36} />
          </Link>
          {RAIL.map((r) => (
            <Link key={r.key} href={r.href(slug)} aria-label={r.label} className={r.key === 'email' ? 'on' : undefined} aria-current={r.key === 'email' ? 'page' : undefined}>
              <Icon name={r.icon} />
            </Link>
          ))}
        </nav>
        <nav className="nav" aria-label="Email">
          <span className="h2">Email</span>
          <EmailNavLinks slug={slug} needs={needs} />
          <EmailSpaceSwitch spaces={spaces} needs={needs} />
        </nav>
        <EmailSendQueue>{children}</EmailSendQueue>
        <Suspense fallback={null}><EmailTabBar slug={slug} /></Suspense>
      </div>
    </div>
  )
}
