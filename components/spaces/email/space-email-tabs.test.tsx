import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

// EMAIL-156 (plan 3.7): behind the Email Home switch the strip is the six tabs of the one model, and the old
// Design, Style and Automation addresses light the tab they now live under.

vi.mock('next/navigation', () => ({ usePathname: () => '/spaces/cedar/settings/email', useSearchParams: () => new URLSearchParams() }))

const { SpaceEmailTabs } = await import('./space-email-tabs')

const labels = (html: string) => [...html.matchAll(/>(Home|Emails|Sequences|Audiences|Results|Settings|Campaigns|Design|Style)</g)].map((m) => m[1])

describe('SpaceEmailTabs (EMAIL-156)', () => {
  it('shows the six tabs of the one model under the switch', () => {
    expect(labels(renderToStaticMarkup(<SpaceEmailTabs slug="cedar" view="settings" />))).toEqual(['Home', 'Emails', 'Sequences', 'Audiences', 'Results', 'Settings'])
  })

  it('keeps the old three tabs when the switch is off', () => {
    expect(labels(renderToStaticMarkup(<SpaceEmailTabs slug="cedar" />))).toEqual(['Campaigns', 'Design', 'Style'])
  })

  it('lights Sequences on the Automation page', () => {
    const html = renderToStaticMarkup(<SpaceEmailTabs slug="cedar" view="sequences" />)
    expect(html).toMatch(/aria-current="page"[^>]*href="\/spaces\/cedar\/settings\/automation"|href="\/spaces\/cedar\/settings\/automation"[^>]*aria-current="page"/)
  })

  it('stands as a side nav beside the page under the frame switch (EMAIL-176, C02)', () => {
    vi.stubEnv('EMAIL_FRAME_V2_ENABLED', '1')
    try {
      const html = renderToStaticMarkup(<SpaceEmailTabs slug="cedar" view="emails" />)
      expect(html).toContain('<nav data-email-frame-nav')
      const nav = html.slice(html.indexOf('<nav data-email-frame-nav'))
      expect(labels(nav)).toEqual(['Home', 'Emails', 'Sequences', 'Audiences', 'Results', 'Settings'])
      expect(nav).toMatch(/aria-current="page"[^>]*href="\/spaces\/cedar\/settings\/email\?view=emails"|href="\/spaces\/cedar\/settings\/email\?view=emails"[^>]*aria-current="page"/)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('keeps the tab strip when the frame switch is off', () => {
    expect(renderToStaticMarkup(<SpaceEmailTabs slug="cedar" view="emails" />)).not.toContain('<nav data-email-frame-nav')
  })
})
