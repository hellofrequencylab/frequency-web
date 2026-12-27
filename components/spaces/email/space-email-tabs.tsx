import { UnderlineTabs } from '@/components/ui/underline-tabs'

// THE SPACE EMAIL TABS (SCAN-1445). Email is one place with three views: Campaigns (write and send),
// Design (the canvas editor) and Style (the default colors). Each view keeps its own address, so every
// saved link still opens the same view; the strip is what makes them read as one page.
//
// EMAIL HOME (EMAIL-150/151): behind EMAIL_HOME_V2_ENABLED the page passes `view`, and the strip leads with
// Home and the one Emails list, then Sequences (the Automation page), Audiences, Results, Settings, Design and Style.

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
    { href: `${base}/marketing`, label: 'Design' },
    { href: `${base}/settings/email-style`, label: 'Style' },
  ]
}

export function SpaceEmailTabs({ slug, view }: { slug: string; view?: 'home' | 'emails' | 'results' | 'audiences' | 'settings' | 'write' }) {
  if (!view) return <UnderlineTabs label="Email" tabs={spaceEmailTabs(slug)} />
  const tabs = homeTabs(slug)
  const active = { home: 0, emails: 1, write: 1, audiences: 3, results: 4, settings: 5 }[view]
  return <UnderlineTabs label="Email" tabs={tabs} activeHref={tabs[active].href} />
}
