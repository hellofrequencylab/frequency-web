import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { GLOBAL_DAILY_CAP_USD } from '@/lib/ai/budget'
import type { AiFeatureRow } from './load-ai'
import { AiControlsView } from './ai-controls-view'

vi.mock('./toggle', () => ({ AiToggle: () => null }))
vi.mock('./reindex-help-button', () => ({ ReindexHelpButton: () => null }))
vi.mock('./autonomy-controls', () => ({ AutonomyControls: () => null }))

function render(rows: AiFeatureRow[] | null) {
  return renderToStaticMarkup(<AiControlsView data={{
    enabled: true, envReady: true, rows: rows ?? [], events: [], helpChunks: 10,
    accountingAvailable: rows !== null, totalSpend: rows && rows.reduce((sum, r) => sum + r.spent, 0),
  }} />)
}

const base: AiFeatureRow = {
  feature: 'vera-chat', spent: 2, reserved: 0, uncertain: 0, pendingIds: [], cap: 5, tokens: null,
}

it.each([[1.5, 70], [2.5, 90], [3, 100], [4, 100]])('counts %d reserved toward the %d percent warning', (reserved, level) => {
  const html = render([{ ...base, reserved }])
  expect(html).toContain(`reached ${level}% of its daily cap`)
  expect(html).toContain(level === 100 ? 'role="alert"' : 'role="status"')
  expect(html).not.toContain('>OK<')
})

it.each([70, 90, 100])('shows a combined %d percent warning even when every feature is below its threshold', (level) => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    ...base, feature: 'surface-' + i, spent: 1, reserved: GLOBAL_DAILY_CAP_USD * level / 1000 - 1,
  }))
  const html = render(rows)
  expect(html).toContain(`All features reached ${level}%`)
  expect(html).not.toContain('of its daily cap')
})

it('shows small uncertain amounts and includes them in cap warnings', () => {
  const html = render([{ ...base, uncertain: 0.0001, pendingIds: ['case1'] }])
  expect(html).toContain('&lt;$0.01 is uncertain')
  expect(html).toContain('case1')
  expect(html).not.toContain('>OK<')
  expect(render([{ ...base, reserved: 1, uncertain: 1.5 }])).toContain('reached 90%')
})

it('shows partial cache coverage inline and stays quiet below the threshold', () => {
  const html = render([{ ...base, tokens: {
    splitRows: 2, unsplitRows: 1, cacheReadTokens: 12, cacheCreationTokens: 54, promptTokens: 80, outputTokens: 10,
  } }])
  expect(html).toContain('Cache data for 2 of 3 requests')
  expect(html).toContain('12 read, 54 written')
  expect(html).not.toContain('Review AI usage')
})

it('announces unavailable accounting without a zero total or healthy state', () => {
  const html = render(null)
  expect(html).toContain('role="alert"')
  expect(html).toContain('Usage accounting is unavailable')
  expect(html).not.toContain('$0.00')
  expect(html).not.toContain('>OK<')
})
