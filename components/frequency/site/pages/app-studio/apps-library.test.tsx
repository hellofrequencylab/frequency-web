import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import AppsPage, { dynamic, metadata } from '@/app/(marketing)/build/apps/page'
import { appNotes } from '@/app/(marketing)/build/apps/app-notes'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import { BUILD_PAGES } from '@/app/(brief)/build/build-pages'
import { getBuildViewer } from '@/lib/build-access/store'
import { PRIVATE_PAGES } from '@/lib/how/brief-events'
import { allBuiltIns, appIds, productIds, featureHomes, workspaceParents } from '@/lib/apps/products'
import { businessGroups, filterLibrary, featureResults, resolveApp, relayWorkspace } from './apps-library'

vi.mock('@/app/(brief)/build/_library/gate', () => ({ buildGate: vi.fn() }))
vi.mock('@/lib/apps/space-launcher', () => ({ singleSpaceLinks: async () => undefined }))
vi.mock('@/lib/build-access/store', () => ({ getBuildViewer: vi.fn() }))
vi.mock('@/components/frequency/site/shell/private-page-tracker', () => ({ PrivatePageTracker: () => null }))

describe('Private Build app library', () => {
  it('never renders a product before the gate', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce('restricted')
    expect(await AppsPage()).toBe('restricted')
    expect(buildGate).toHaveBeenCalledWith('apps', { bare: true })
    expect(getBuildViewer).not.toHaveBeenCalled()
    expect(dynamic).toBe('force-dynamic')
    expect(metadata.robots).toMatchObject({ index: false })
    expect(PRIVATE_PAGES).toContain('/build/apps')
    expect(BUILD_PAGES.filter((p) => p.href === '/build/apps')).toHaveLength(1)
  })
  it('lists every app once and respects distinct Build permissions', async () => {
    const viewer = {
      profileId: 'tester',
      isStaff: false,
      openable: new Set(['apps']),
      library: { categories: [], items: [], roles: [] },
    }
    for (const staff of [false, true]) {
      vi.mocked(buildGate).mockResolvedValueOnce(null)
      vi.mocked(getBuildViewer).mockResolvedValueOnce({ ...viewer, isStaff: staff })
      const { document } = new JSDOM(renderToStaticMarkup(await AppsPage())).window
      const links = Array.from(document.querySelectorAll('.al-card'), a=>a.getAttribute('href'))
      expect(links).toHaveLength(appIds.length)
      const tags = Array.from(document.querySelectorAll('.al-card .al-tag'), tag=>tag.textContent)
      expect(tags).toHaveLength(appIds.length)
      for (const tag of tags) expect(['Free','Business','Collective','Network','Pilot','On hold']).toContain(tag)
      expect(document.querySelectorAll('.al-card p')).toHaveLength(appIds.length)
      expect(document.querySelectorAll('.ai-tasks button')).toHaveLength(7)
      expect(document.querySelector('.ai-sort select')?.closest('[hidden]')).toBeNull()
      expect(document.querySelectorAll('.al-card .al-icon')).toHaveLength(appIds.length)
      expect(document.querySelectorAll('.al-card img, .al-thumbnail')).toHaveLength(0)
      expect(document.querySelectorAll('.al-band img.al-category-art')).toHaveLength(4)
      expect(document.querySelector('#shelf-Personal a[href="#about/membership-card"]')).toBeTruthy()
      expect(document.querySelector('#shelf-Business a[href="#about/calendar"] h3')?.textContent).toBe('Calendar')
      expect(document.querySelector('#shelf-Business a[href="#about/team"] h3')?.textContent).toBe('Team')
      expect(appIds).toHaveLength(27)
      expect(links).toContain('#about/frequency-relay')
      expect(links).not.toContain('#about/sales-flow')
      expect(document.querySelector('a[href="#about/frequency-relay"]')?.textContent).toContain('shared inbox')
      expect(document.querySelectorAll('.al-section')).toHaveLength(4)
      expect(document.querySelectorAll('.al-band h2 button, .al-shelf-content[hidden]')).toHaveLength(0)
      expect(document.body.textContent).not.toMatch(/Collapse all|Expand all/)
      expect(document.querySelectorAll('.al-band .al-see')).toHaveLength(4)
      expect(document.querySelectorAll('.al-cluster')).toHaveLength(5)
      expect(document.querySelectorAll('.al-built a')).toHaveLength(allBuiltIns.length)
      expect(links).not.toContain('#about/regulars')
      expect(links).toContain('#about/check-in-loyalty')
      expect(new Set(links).size).toBe(links.length)
      expect(links).toContain('#about/mindmap-studio')
      expect(links).toContain('#about/onesky')
      expect(!!document.querySelector('a[href="/build/system-map"]')).toBe(staff)
      expect(!!document.querySelector('a[href="/build/app-catalog"]')).toBe(staff)
    }
  })
  it('covers every app and links only to other known apps', () => {
    expect(Object.keys(appNotes).sort()).toEqual([...productIds].sort())
    for (const id of productIds) {
      const n = appNotes[id]
      if(id==='cards'||id==='staff'){
        expect(n.score).toBeNull()
        expect(n.days).toBeNull()
      }else{
        expect(n.score).toBeGreaterThan(0)
        expect(n.score).toBeLessThanOrEqual(100)
        expect(n.days).toMatch(/^\d+–\d+$/)
      }
      expect(n.starting && n.next && n.evidence && n.measure).toBeTruthy()
      expect(n.related.length).toBeGreaterThan(1)
      for (const k of n.related) expect(k !== id && productIds.includes(k)).toBe(true)
    }
  })
  it('searches features, aliases, pricing and the actual review stages', () => {
    const select = (q = '', group = 'All apps', scope = 'All apps') =>
      filterLibrary(appNotes, q, group, scope).sort()
    expect(select('human design', 'Business')).toContain('chart')
    expect(select('mind map')).toContain('maps')
    expect(select('NFC', 'Personal', 'Standalone')).toEqual([])
    expect(select('NFC', 'Business', 'Standalone')).toEqual(['qr'])
    expect(select('', '', 'Standalone')).toEqual([])
    expect(select('', 'All apps', 'Standalone')).toEqual(['book', 'events', 'qr'])
    expect(select('', 'All apps', 'First pilot')).toEqual(['book', 'door', 'events', 'qr'])
    expect(select('', 'All apps', 'Business add-ons')).toEqual(['chart', 'maps'])
    expect(select('', 'All apps', 'Launch hold')).toEqual(['market'])
  })
  it('keeps features and shared apps visible without duplicate app records',()=>{
    const ids = (group:string) => filterLibrary(appNotes,'',group,'All apps').sort()
    expect(ids('Personal')).toEqual(['cards','chart','learn','spot'])
    expect(ids('Community')).toEqual(['circles','events','market'])
    expect(ids('Network')).toEqual(['network','partner'])
    expect(ids('Business')).toEqual(businessGroups.flatMap(g=>g.ids).sort())
    expect(ids('Business')).toEqual(expect.arrayContaining(['time','learn','spot','chart','maps','qr','door']))
    expect(featureResults(appNotes,'','Personal','All apps').map(row=>row.label)).toEqual(['Personal QR','Energy Matrix','Academy'])
    expect(filterLibrary(appNotes,'human design','Personal','All apps')).toEqual(['chart'])
    expect(filterLibrary(appNotes,'personal QR','Personal','All apps')).toEqual(['cards'])
    expect(resolveApp('personal-qr-studio')).toBe('cards')
    expect(resolveApp('personal-onesky')).toBe('chart')
    expect(featureResults(appNotes,'','Community','Launch hold').map(row=>row.id)).toEqual(['housing'])
    expect(filterLibrary(appNotes,'','All apps','Pilots')).toEqual(['guide','device'])
    expect([...appIds,...Object.keys(featureHomes),...Object.keys(workspaceParents)].sort()).toEqual([...productIds].sort())
  })
  it('finds both Relay workspaces under one app and preserves Sales Flow links', () => {
    for (const anchor of ['sales', 'sales-flow', 'frequency-relay/sales-flow']) {
      expect(resolveApp(anchor)).toBe('messages')
      expect(relayWorkspace(anchor)).toBe('sales')
    }
    expect(relayWorkspace('frequency-relay')).toBe('messages')
    expect(relayWorkspace('frequency-relay/inbox')).toBe('messages')
    for (const term of ['Sales Flow', 'CRM', 'Inbox', 'deal stages', 'pipeline']) {
      const matches = filterLibrary(appNotes, term, 'Business', 'All apps')
      expect(matches).toContain('messages')
      expect(matches).not.toContain('sales')
    }
  })
  it('keeps Calendar in Business under its new name and old shortcuts', () => {
    for (const key of ['team-calendar', 'calendar', 'team-planner', 'calendar-projects']) expect(resolveApp(key)).toBe('time')
    for (const term of ['Calendar', 'Team Calendar', 'Team Planner', 'projects']) {
      expect(filterLibrary(appNotes, term, 'Business', 'All apps')).toContain('time')
      expect(filterLibrary(appNotes, term, 'Personal', 'All apps')).not.toContain('time')
    }
  })
  it('preserves renamed links and locates the host apps of former pilots',()=>{
    for(const [old,id] of Object.entries({'calendar-projects':'time',shop:'shop',sales:'messages',sites:'web','door-team':'door',introductions:'match',regulars:'loyal',listen:'listen'})){
      expect(resolveApp(old)).toBe(id)
    }
    for(const [q,id] of Object.entries({'Local Pass':'hunt',listen:'audio',regulars:'door',housing:'market',unicorn:'device','calendar projects':'time',shop:'shop',sites:'web',introductions:'circles'})){
      expect(filterLibrary(appNotes,q,'All apps','All apps')).toContain(id)
    }
  })
})
