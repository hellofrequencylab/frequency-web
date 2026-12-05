import { describe, expect, it } from 'vitest'
import { FOCUS_HOME, isCutPath } from '@/lib/focus'
import { NAV_AREAS } from '@/lib/nav-areas'
import { calmSpine } from '@/lib/nav/registry'
import { frontDoorRedirect } from '@/lib/nav/front-door'
import { FQ_NAV, FQ_SHORTCUTS, FEED_HREF, SHOW_MESSAGES, homeFeedItem, canShow } from '@/components/frequency/members/shell/nav'

describe('focus mode: the app is Events, a profile and points', () => {
  it('cuts whole segments only', () => {
    expect(isCutPath('/feed')).toBe(true)
    expect(isCutPath('/circles/abc?x=1')).toBe(true)
    expect(isCutPath('/events/scan')).toBe(true)
    expect(isCutPath('/events')).toBe(false)
    expect(isCutPath('/events/new')).toBe(false)
    expect(isCutPath('/marketing')).toBe(false)
    expect(isCutPath('/admin')).toBe(false)
    expect(isCutPath('/api/feed')).toBe(false)
  })

  it('a signed-in member lands on Events', () => {
    expect(frontDoorRedirect({ pathname: '/', signedIn: true, preview: false })).toBe(FOCUS_HOME)
    expect(FEED_HREF).toBe(FOCUS_HOME)
    expect(homeFeedItem('/events').href).toBe(FOCUS_HOME)
  })

  it('no nav surface links into a cut area', () => {
    expect(NAV_AREAS.filter((a) => isCutPath(a.href))).toEqual([])
    expect(calmSpine().map((t) => t.node.id)).toEqual(['events'])
    const rows = FQ_NAV.flatMap((s) => [s.href, ...s.cols.flatMap((c) => c.items.map((i) => i.href)), ...s.cards.map((c) => c.href)])
    expect(rows.filter(isCutPath)).toEqual([])
    expect(FQ_SHORTCUTS.filter((s) => canShow(s, {})).map((s) => s.href).filter(isCutPath)).toEqual([])
  })

  it('there is no messaging door', () => {
    expect(SHOW_MESSAGES).toBe(false)
  })
})
