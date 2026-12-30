// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { campaignRecipients, type RecipientReport } from '@/lib/spaces/campaign-recipients'
import { RecipientReportPanel } from './recipient-report'

vi.mock('@/lib/spaces/campaign-recipients', () => ({ campaignRecipients: vi.fn() }))
const data: RecipientReport = {
  rows: [{ email: 'local@example.test', status: 'delivered', clicked: false, opened: true }],
  counts: { all: 26, delivered: 26, clicked: 0, opened: 1, issues: 0 },
  page: 1, pages: 2,
}

it('loads only on request, pages and filters, clears recipient activity on revoked access or a late reply', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const load = vi.mocked(campaignRecipients).mockResolvedValue(data)
  const click = async (name: string) => {
    const button = [...host.querySelectorAll('button')].find(b => b.textContent?.startsWith(name))
    expect(button).toBeDefined()
    await act(async () => button!.click())
  }
  try {
    await act(async () => root.render(<RecipientReportPanel slug="studio" spaceId="s" campaignId="a" />))
    expect(load).not.toHaveBeenCalled()
    await click('View recipients')
    expect(host.textContent).toContain('local@example.test')
    expect(host.textContent).toContain('Delivered · Open recorded · No click recorded')
    expect(host.textContent).toContain('automatically')
    await click('Next')
    expect(load).toHaveBeenLastCalledWith('studio', 's', 'a', 'all', '', 2)
    await click('Opened')
    expect(load).toHaveBeenLastCalledWith('studio', 's', 'a', 'opened', '', 1)
    load.mockResolvedValueOnce({ ...data, rows: [] })
    await click('Clicked')
    expect(host.textContent).toContain('No matching recipients')
    await click('Reset')
    expect(host.textContent).toContain('local@example.test')
    load.mockResolvedValueOnce(null)
    await click('Refresh')
    expect(host.textContent).not.toContain('local@example.test')
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Check your access')
    let resolve!: (r: RecipientReport) => void
    load.mockImplementationOnce(() => new Promise(r => { resolve = r }))
    await click('Refresh')
    await click('Hide recipients')
    await act(async () => resolve(data))
    expect(host.textContent).not.toContain('local@example.test')
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
