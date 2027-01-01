import { expect, it, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { buildGate } from '../_library/gate'
import { getPlatformSetting } from '@/lib/platform-flags'
import CreatorBetaPage, { dynamic, metadata } from './page'
import { readPlan } from './plan'
import { cleanBriefBatch } from '@/lib/how/brief-events'

vi.mock('server-only', () => ({}))
vi.mock('../_library/gate', () => ({ buildGate: vi.fn() }))
vi.mock('@/lib/build-access/store', () => ({ getBuildViewer: async () => ({ profileId: 'viewer' }) }))
vi.mock('@/lib/platform-flags', () => ({ getPlatformSetting: vi.fn() }))
vi.mock('@/components/frequency/site/shell/private-page-tracker', () => ({ PrivatePageTracker: () => null }))

const note = ['Private marker', 'Synthetic example']
const path = { start: note, question: 'Question?', yes: note, no: note, finish: note }
const sample = {
  region: 'Example', intro: 'Test overview', baseline: ['One', 'Two', 'Three'].map(n => ['1', n]),
  months: ['Jan', 'Feb', 'Mar'].map((label, i) => ({
    label, title: 'Test', lead: 'Intro', gate: 'Decision',
    weeks: Array.from({ length: i === 2 ? 5 : 4 }, (_, j) => [label + j, 'Week', 'Task', 'Check', 'Goal']),
  })),
  paths: ['A', 'B'].map(label => ({ ...path, label })),
  metrics: Array.from({ length: 8 }, (_, i) => ['Metric ' + i, 'Rule', 1, 2, 3]),
  sections: ['A', 'B', 'C'].map(title => ({ title, rows: [note] })), close: 'Review',
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(buildGate).mockResolvedValue(null)
  vi.mocked(getPlatformSetting).mockImplementation(async key =>
    key === 'build_creator_beta_owner_v1' ? 'viewer' : JSON.stringify(sample))
})

it('checks the library before any private read, even for the owner', async () => {
  vi.mocked(buildGate).mockResolvedValue(<p>Locked</p>)
  expect(renderToStaticMarkup(await CreatorBetaPage())).toBe('<p>Locked</p>')
  expect(getPlatformSetting).not.toHaveBeenCalled()
  expect(dynamic).toBe('force-dynamic')
  expect(metadata.robots).toMatchObject({ index: false, follow: false })
})

it('also requires the exact owner and never sends the plan to another library reader', async () => {
  vi.mocked(getPlatformSetting).mockResolvedValue('someone-else')
  expect(renderToStaticMarkup(await CreatorBetaPage())).not.toContain('Private marker')
  expect(await readPlan(null)).toBeNull()
  expect(await readPlan('viewer')).toBeNull()
  expect(getPlatformSetting).not.toHaveBeenCalledWith('build_creator_beta_v1', expect.anything())
})

it('renders every week and both decision branches with an accessible scorecard', async () => {
  const html = renderToStaticMarkup(await CreatorBetaPage())
  const doc = new JSDOM(html).window.document
  expect(doc.querySelectorAll('.cb-road details')).toHaveLength(13)
  expect(doc.querySelectorAll('figure .cb-branches > div')).toHaveLength(4)
  expect(doc.querySelectorAll('table tbody th[scope=row]')).toHaveLength(8)
  for (const anchor of doc.querySelectorAll<HTMLAnchorElement>('.cb-book nav a')) {
    expect(doc.getElementById(anchor.hash.slice(1))).toBeTruthy()
  }
  expect(cleanBriefBatch({ page: '/build/creator-beta', sid: 'abc12345678', events: [{ name: 'how.view', t: 1 }] })?.page).toBe('/build/creator-beta')
})

it('fails closed on broken or incomplete copy', async () => {
  for (const data of ['{', 'null', JSON.stringify({ ...sample, months: [] })]) {
    vi.mocked(getPlatformSetting).mockImplementation(async key => key.endsWith('owner_v1') ? 'viewer' : data)
    expect(await readPlan('viewer')).toBeNull()
  }
})
