import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { NewWorldLayoutFrames } from './new-world-layouts-acceptance'
import { NEW_WORLD_KIT_LAYOUTS, NewWorldKitSpotlightLayout } from './new-world-kit-layouts'
import { newWorldKitSpotlightContent, newWorldLinkPageContent, newWorldNoLinksContent, newWorldProfilePageContent, newWorldSpotlightIsEmpty } from '@/lib/spotlight/new-world-kit-content'

const frames = (html: string) => html.split('<figure').slice(1).map((f) => f.replace(/<style>[\s\S]*?<\/style>/g, ''))

describe('the Spotlight Layouts acceptance frames (BLD-214C)', () => {
  it('draws the six real layouts in the register asked for, each with its name and blurb', () => {
    for (const register of ['night', 'day'] as const) {
      const fs = frames(renderToStaticMarkup(<NewWorldLayoutFrames register={register} state="button" />))
      expect(fs.map((f) => f.match(/data-layout="([^"]+)"/)?.[1])).toEqual(NEW_WORLD_KIT_LAYOUTS.map((l) => l.id))
      fs.forEach((f, i) => {
        expect(f).toContain(`data-th="${register}"`)
        expect(f).toContain(NEW_WORLD_KIT_LAYOUTS[i]!.blurb)
        expect(f).toContain('nws-btn')
        expect(f).not.toContain('nws-empty')
      })
    }
  })

  it('gives every layout one empty line and no button when there are no links yet', () => {
    const fs = frames(renderToStaticMarkup(<NewWorldLayoutFrames register="night" state="empty" />))
    expect(fs).toHaveLength(6)
    for (const f of fs) {
      expect(f.match(/class="nws-empty"/g)).toHaveLength(1)
      expect(f).toMatch(/no links yet/i)
      expect(f).not.toContain('nws-btn')
      expect(f).not.toContain('href=')
      expect(f).not.toContain('—')
    }
  })

  it('calls a page empty only when it has no door, offer, open time or main button', () => {
    expect(newWorldSpotlightIsEmpty(newWorldNoLinksContent('general'))).toBe(true)
    expect(newWorldSpotlightIsEmpty(newWorldKitSpotlightContent('general'))).toBe(false)
    expect(newWorldSpotlightIsEmpty(newWorldKitSpotlightContent('general', { sample: false }))).toBe(false)
    // A link page with no links still has its message button, so it is not empty.
    expect(newWorldSpotlightIsEmpty(newWorldLinkPageContent({ name: 'A', tagline: null, messageHref: 'mailto:a@example.com', links: [], closing: null }))).toBe(false)
  })

  it('tells a visitor to a Space link page only the fact, never how to switch a function on', () => {
    const bare = newWorldProfilePageContent({ name: 'Harbor Plumbing', tagline: null, about: null, portrait: null, cover: null, links: [] })
    const html = renderToStaticMarkup(<NewWorldKitSpotlightLayout layout="new-world-kit:profile" content={bare} />)
    expect(html).toContain('>No links yet.</p>')
    expect(html).not.toContain('Switch on a function')
  })
})
