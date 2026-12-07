import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ uploads: [] as { path: string; size: number }[], updates: [] as Record<string, unknown>[] }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        upload: async (path: string, bytes: Uint8Array) => {
          state.uploads.push({ path, size: bytes.byteLength })
          return { error: null }
        },
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://signed.test/${path}` } }),
      }),
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { metadata: { sender_mismatch: true } } }) }) }),
      update: (patch: Record<string, unknown>) => {
        state.updates.push(patch)
        return { eq: async () => ({ error: null }) }
      },
    }),
  }),
}))

import {
  attachmentStoragePath,
  captureInboundAttachments,
  healMissingAttachments,
  pickAttachments,
  readStoredAttachments,
  safeAttachmentName,
} from './inbound-attachments'

beforeEach(() => {
  state.uploads = []
  state.updates = []
  process.env.RESEND_API_KEY = 're_test'
})

describe('pure helpers', () => {
  it('keeps a real attachment and drops small inline signature art', () => {
    const picked = pickAttachments([
      { filename: 'portfolio.pdf', content_type: 'application/pdf', content_disposition: 'attachment', size: 5_600_000, download_url: 'https://x/1' },
      { filename: 'logo.png', content_type: 'image/png', content_disposition: 'inline', content_id: 'ii_1', size: 4_000, download_url: 'https://x/2' },
      { filename: 'photo.jpg', content_type: 'image/jpeg', content_disposition: 'inline', size: 900_000, download_url: 'https://x/3' },
      { filename: 'no-link.txt', content_type: 'text/plain', download_url: null },
    ])
    expect(picked.map((a) => a.filename)).toEqual(['portfolio.pdf', 'photo.jpg'])
  })

  it('makes a safe storage name and path', () => {
    expect(safeAttachmentName('Jack Up the Vibe/../Portfolio.pdf', 0)).toBe('Jack_Up_the_Vibe..Portfolio.pdf')
    expect(safeAttachmentName('', 2)).toBe('attachment-3')
    expect(attachmentStoragePath('c1', 'm1', 0, 'a.pdf')).toBe('conversations/c1/m1/1-a.pdf')
  })

  it('reads only well-formed stored attachments', () => {
    expect(readStoredAttachments({ attachments: [{ filename: 'a.pdf', path: 'p', size: 3 }, { nope: 1 }] })).toEqual([
      { filename: 'a.pdf', path: 'p', size: 3, contentType: null },
    ])
    expect(readStoredAttachments(null)).toEqual([])
  })
})

describe('captureInboundAttachments', () => {
  it('copies each file into storage and records the list on the message, keeping existing metadata', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/emails/receiving/rcv_1/attachments')) {
        return new Response(JSON.stringify({ data: [{ id: 'a1', filename: 'portfolio.pdf', content_type: 'application/pdf', content_disposition: 'attachment', size: 3, download_url: 'https://files.test/a1' }] }), { status: 200 })
      }
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const got = await captureInboundAttachments({ emailId: 'rcv_1', conversationId: 'c1', messageId: 'm1' })
    expect(got).toEqual([{ filename: 'portfolio.pdf', contentType: 'application/pdf', size: 3, path: 'conversations/c1/m1/1-portfolio.pdf' }])
    expect(state.uploads).toEqual([{ path: 'conversations/c1/m1/1-portfolio.pdf', size: 3 }])
    const meta = state.updates[0]!.metadata as Record<string, unknown>
    expect(meta).toMatchObject({ sender_mismatch: true, resend_email_id: 'rcv_1', attachments_checked: true })
    expect((meta.attachments as unknown[]).length).toBe(1)
    vi.unstubAllGlobals()
  })

  it('returns null and records nothing when the provider does not answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 })))
    expect(await captureInboundAttachments({ emailId: 'rcv_1', conversationId: 'c1', messageId: 'm1' })).toBeNull()
    expect(state.updates).toEqual([])
    vi.unstubAllGlobals()
  })
})

describe('healMissingAttachments', () => {
  it('only asks about unchecked, recent inbound email messages', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })))
    const find = vi.fn(async () => 'rcv_9')
    const now = new Date().toISOString()
    await healMissingAttachments(
      [
        { id: 'out', conversationId: 'c', direction: 'outbound', channel: 'email', createdAt: now },
        { id: 'done', conversationId: 'c', direction: 'inbound', channel: 'email', createdAt: now, metadata: { attachments_checked: true } },
        { id: 'old', conversationId: 'c', direction: 'inbound', channel: 'email', createdAt: '2020-01-01T00:00:00Z', externalMessageId: '<x>' },
        { id: 'new', conversationId: 'c', direction: 'inbound', channel: 'email', createdAt: now, externalMessageId: '<y>' },
      ],
      find,
    )
    expect(find).toHaveBeenCalledTimes(1)
    expect(find).toHaveBeenCalledWith('<y>')
    expect(state.updates.length).toBe(1)
    vi.unstubAllGlobals()
  })
})
