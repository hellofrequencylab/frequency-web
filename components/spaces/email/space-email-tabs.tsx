import { UnderlineTabs } from '@/components/ui/underline-tabs'

// THE SPACE EMAIL TABS (SCAN-1445). Email is one place with three views: Campaigns (write and send),
// Design (the canvas editor) and Style (the default colors). Each view keeps its own address, so every
// saved link still opens the same view; the strip is what makes them read as one page.

/** The three views of a Space's Email page, in tab order. */
function spaceEmailTabs(slug: string) {
  const base = `/spaces/${slug}`
  return [
    { href: `${base}/settings/email`, label: 'Campaigns' },
    { href: `${base}/marketing`, label: 'Design' },
    { href: `${base}/settings/email-style`, label: 'Style' },
  ]
}

export function SpaceEmailTabs({ slug }: { slug: string }) {
  return <UnderlineTabs label="Email" tabs={spaceEmailTabs(slug)} />
}
