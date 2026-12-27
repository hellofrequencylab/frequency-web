import { UnderlineTabs } from '@/components/ui/underline-tabs'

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

export function SpaceEmailTabs({ slug, view }: { slug: string; view?: SpaceEmailView }) {
  if (!view) return <UnderlineTabs label="Email" tabs={spaceEmailTabs(slug)} />
  const tabs = homeTabs(slug)
  return <UnderlineTabs label="Email" tabs={tabs} activeHref={tabs[ACTIVE_TAB[view]].href} />
}
