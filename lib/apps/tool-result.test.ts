import { expect, it, vi } from 'vitest'
import { observe } from '@/lib/analytics/observe'
import { resultCounter } from './tool-result'

vi.mock('@/lib/analytics/observe', () => ({ observe: vi.fn() }))
it('keeps repeat downloads, new attempts and examples distinct', () => {
  const first = resultCounter('maps', false)
  first('svg')
  first('json')
  resultCounter('maps', false)('json')
  const demo = resultCounter('qr', true)
  demo('png')
  demo('svg')
  expect(vi.mocked(observe).mock.calls.map(([kind, data, options]) =>
    [kind, data?.sample, data?.proxy, options?.path])).toEqual([
    ['task_complete', false, 'download_started', '/tools/mindmap'],
    ['repeat_download', false, 'download_started', '/tools/mindmap'],
    ['task_complete', false, 'download_started', '/tools/mindmap'],
    ['task_complete', true, 'download_started', '/tools/qr'],
    ['repeat_download', true, 'download_started', '/tools/qr'],
  ])
})
