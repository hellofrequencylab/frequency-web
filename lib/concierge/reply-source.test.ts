import { afterEach, beforeEach, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
const faqs = vi.hoisted(() => vi.fn())
vi.mock('@/lib/spaces/content-data', () => ({ getSpaceFaqs: faqs }))
import { inquiryReplySource, quotedAnswer } from './reply-source'

const space = { id: 'space-a', slug: 'studio', status: 'active', type: 'business',
  preferences: { profileLayout: { rows: [{ id: 'r1', columns: 1, cells: [['faq', 'contactForm']] }] } } }
const parking = { id: '1', question: 'Where is parking?', answer: 'Use the east lot.\nGate code at the door.' }
beforeEach(() => { faqs.mockClear();
  vi.stubEnv('CONCIERGE_SPACE_IDS', 'space-a')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://example.test/')
  faqs.mockResolvedValue([parking])
})
afterEach(() => vi.unstubAllEnvs())

it('names and links the published answer only while the reply still quotes it as published', async () => {
  const quoted = 'Hi Lee, Use the east lot. Gate code at the door. See you soon.'
  expect(await inquiryReplySource(space, 'Studio', quoted)).toEqual({
    line: 'A person at Studio sent this reply. It includes an answer they publish: https://example.test/spaces/studio#faq',
    metadata: { answered_by: 'source', answer_source: 'Where is parking?' },
  })
  const person = { line: 'A person at Studio wrote this reply.', metadata: { answered_by: 'person' } }
  expect(await inquiryReplySource(space, 'Studio', 'Use the west lot.')).toEqual(person)
  faqs.mockResolvedValue([{ ...parking, answer: 'Use the north garage.' }])
  expect(await inquiryReplySource(space, 'Studio', quoted)).toEqual(person)
})
it('never links to answers a visitor cannot see', async () => {
  vi.stubEnv('CONCIERGE_SPACE_IDS', '')
  expect((await inquiryReplySource(space, 'Studio', parking.answer)).metadata).toEqual({ answered_by: 'person' })
  expect(faqs).not.toHaveBeenCalled()
})
it('ignores blank and one-word answers, and prefers the fuller of two', () => {
  expect(quotedAnswer('Yes, we open at nine.', [{ question: 'Open?', answer: 'Yes' }, { question: 'X', answer: ' ' }])).toBeNull()
  expect(quotedAnswer('Use the east lot by the river.', [
    { question: 'Short', answer: 'Use the east lot' }, { question: 'Full', answer: 'Use the east lot by the river.' },
  ])?.question).toBe('Full')
})
