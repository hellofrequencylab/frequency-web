import Link from 'next/link'
import { Suspense } from 'react'
import { BarChart3, Home, Mail, Settings, Users, Workflow, type LucideIcon } from 'lucide-react'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { envFlag } from '@/lib/env/string'
import { EmailSpaceSwitcher } from './email-space-switcher'

// THE SPACE EMAIL TABS (SCAN-1445). Email is one place with three views: Campaigns (write and send),
// Design (the canvas editor) and Style (the default colors). Each view keeps its own address, so every
// saved link still opens the same view; the strip is what makes them read as one page.
//
// EMAIL HOME (EMAIL-150/151): behind EMAIL_HOME_V2_ENABLED the page passes `view`, and the strip leads with
// Home and the one Emails list, then Sequences (the Automation page), Audiences, Results and Settings. The
// Design and Style pages light Settings, which links to both (EMAIL-156, plan 3.7), and the Automation page
// lights Sequences, so every old address lands inside the one model.

/** The three views of a Space's Email page, in tab order. */
function spaceEmailTabs(slug: string) {
  const base = `/spaces/${slug}`
  return [
    { href: `${base}/settings/email`, label: 'Campaigns' },
    { href: `${base}/marketing`, label: 'Design' },
    { href: `${base}/settings/email-style`, label: 'Style' },
  ]
}

function homeTabs(slug: string) {
  const base = `/spaces/${slug}`
  return [
    { href: `${base}/settings/email`, label: 'Home' },
    { href: `${base}/settings/email?view=emails`, label: 'Emails' },
    { href: `${base}/settings/automation`, label: 'Sequences' },
    { href: `${base}/settings/email?view=audiences`, label: 'Audiences' },
    { href: `${base}/settings/email?view=results`, label: 'Results' },
    { href: `${base}/settings/email?view=settings`, label: 'Settings' },
  ]
}

/** Which of the six tabs a view lights. Design and Style live under Settings (EMAIL-156). */
const ACTIVE_TAB = { home: 0, emails: 1, write: 1, sequences: 2, audiences: 3, results: 4, settings: 5 } as const
export type SpaceEmailView = keyof typeof ACTIVE_TAB

const ICONS: readonly LucideIcon[] = [Home, Mail, Workflow, Users, BarChart3, Settings]

// THE EMAIL FRAME (EMAIL-176, screen C02). Behind EMAIL_FRAME_V2_ENABLED, from laptop width up the six places stand
// as a side nav to the left of the page (heading and all), like the screens; below that the tab strip stays. The
// page keeps its own markup: the nav marks itself, and one scoped rule turns its parent into two columns, so no
// template or page wrapper changes. Never the core theme's CSS.
const FRAME_CSS = `@media (min-width:1024px){
:where(*):has(> [data-email-frame-nav]){display:grid;grid-template-columns:13rem minmax(0,1fr);column-gap:2.5rem;align-items:start}
:where(*):has(> [data-email-frame-nav]) > *{grid-column:2}
:where(*):has(> [data-email-frame-nav]) > [data-email-frame-nav]{grid-column:1;grid-row:1 / span 40;position:sticky;top:calc(var(--app-header-h, 4rem) + 1rem)}
}`

export function SpaceEmailTabs({ slug, view }: { slug: string; view?: SpaceEmailView }) {
  if (!view) return <UnderlineTabs label="Email" tabs={spaceEmailTabs(slug)} />
  const tabs = homeTabs(slug)
  const active = tabs[ACTIVE_TAB[view]].href
  if (!envFlag('EMAIL_FRAME_V2_ENABLED')) return <UnderlineTabs label="Email" tabs={tabs} activeHref={active} />
  return (
    <>
      <style href="space-email-frame" precedence="medium">{FRAME_CSS}</style>
      <div className="lg:hidden">
        <UnderlineTabs label="Email" tabs={tabs} activeHref={active} />
      </div>
      <nav data-email-frame-nav="" aria-label="Email" className="hidden space-y-1 lg:block">
        <p className="px-3 pb-2 text-card-title font-bold text-text">Email</p>
        {tabs.map((t, i) => {
          const Icon = ICONS[i]
          const on = t.href === active
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={on ? 'page' : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-control px-3 text-body-sm font-semibold transition-colors ${
                on ? 'bg-surface-elevated text-text' : 'text-muted hover:bg-surface-elevated hover:text-text'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              {t.label}
            </Link>
          )
        })}
        {/* EMAIL-185: the foot of the nav names the Space and switches to another one you run (D1-D9). */}
        <Suspense fallback={null}>
          <EmailSpaceSwitcher slug={slug} />
        </Suspense>
      </nav>
    </>
  )
}
