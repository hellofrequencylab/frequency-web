// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const calls = vi.hoisted(() => ({ created: 0, updated: [] as string[], sent: [] as unknown[], cancel: {} as unknown }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/lib/spaces/campaigns', () => ({
  listSpaceCampaigns: async () => [
    { id: 'due', status: 'scheduled', subject: 'Later', body: 'Text', scheduledFor: '2027-01-01T00:00:00Z' },
    { id: 'broke', status: 'failed', subject: 'Broken', body: 'Text', sendError: 'No contacts matched the saved audience.' },
    { id: 'designed', status: 'draft', subject: 'Blocks', body: '' },
    { id: 'gone', status: 'sent', subject: 'Done', body: 'Text', recipientCount: 1 },
  ],
}))
vi.mock('@/lib/spaces/campaigns-actions', () => ({
  createSpaceCampaign: async () => (calls.created++, { data: { id: 'new' } }),
  updateSpaceCampaign: async (_s: string, _g: string, id: string) => (calls.updated.push(id), { data: undefined }),
  sendSpaceCampaign: async (_s: string, _g: string, id: string, filter: unknown) => (calls.sent.push([id, filter]), { data: { recipientCount: 2 } }),
  scheduleSpaceCampaign: vi.fn(),
  cancelScheduledSpaceCampaign: async () => calls.cancel,
}))
vi.mock('@/components/spaces/email/audience-picker', async () => {
  const { useEffect } = await import('react')
  return {
    AudiencePicker: ({ onCountChange }: { onCountChange: (n: number) => void }) => {
      useEffect(() => onCountChange(2), [onCountChange])
      return null
    },
  }
})
vi.mock('@/components/spaces/email/template-picker', () => ({ TemplatePicker: () => null }))

import { CampaignList } from './campaign-list'
import { ComposerShell } from './composer-shell'

let box: HTMLDivElement
let root: Root
beforeEach(() => {
  calls.created = 0; calls.updated = []; calls.sent = []; calls.cancel = { data: undefined }
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(() => { act(() => root.unmount()); box.remove() })
const press = async (label: string) => {
  const button = [...box.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!
  await act(async () => button.click())
}

it('offers cancel, edit or the designer by status, and nothing to a staff preview', async () => {
  const html = renderToStaticMarkup(await CampaignList({ spaceId: 's', editSlug: 'studio' }))
  expect(html.match(/Cancel send/g)).toHaveLength(1)
  expect(html).toContain('/spaces/studio/settings/email?edit=broke')
  expect(html).toContain('href="/spaces/studio/marketing"')
  expect(html).not.toContain('edit=gone')
  const preview = renderToStaticMarkup(await CampaignList({ spaceId: 's' }))
  expect(preview).not.toMatch(/Cancel send|Keep editing|Edit and try again/)
})

it('a reopened campaign sends its own row to its saved audience, and makes no second campaign', async () => {
  await act(async () => root.render(
    <ComposerShell spaceId="s" slug="studio" tags={[]} canSend
      initial={{ id: 'broke', subject: 'Broken', body: 'Text', topic: 'marketing', filter: { tag: 'yoga' } }} />,
  ))
  expect(box.querySelector<HTMLInputElement>('#campaign-subject')!.value).toBe('Broken')
  await press('Send now')
  expect(calls).toMatchObject({ created: 0, updated: ['broke'], sent: [['broke', { tag: 'yoga' }]] })
  expect(box.textContent).toContain('Sent to 2 people.')
})

it('says when a cancel came too late', async () => {
  calls.cancel = { error: 'This campaign is no longer waiting to send. Refresh to see where it is.' }
  const list = await CampaignList({ spaceId: 's', editSlug: 'studio' })
  await act(async () => root.render(list))
  await press('Cancel send')
  expect(box.querySelector('[role=alert]')?.textContent).toContain('no longer waiting to send')
})
