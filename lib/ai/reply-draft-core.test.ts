import { describe, expect, it } from 'vitest'
import { parseReplyDraft, replyDraftPrompt, type ReplyDraftFacts } from './reply-draft-core'

// EMAIL-160: Vera's reply draft keeps to the Space's own facts, and hands the owner what is theirs.
const facts: ReplyDraftFacts = {
  spaceName: 'Cedar Studio',
  about: 'Breathwork in Carlsbad',
  services: [{ name: 'Private session', price: '$45', minutes: 60 }],
  openTimes: 'Here is the next open time:\nThu, Jan 7, 2:00 PM PST: https://frequ.co/s/cedar/book?at=x',
  thread: [{ from: 'them', body: 'How much is a session and when can I come?' }],
}

describe('reply draft (EMAIL-160)', () => {
  it('keeps a reply that only uses the given price and link', () => {
    const t = JSON.stringify({ reply: 'A private session is $45 for an hour.\n\nThu, Jan 7, 2:00 PM PST: https://frequ.co/s/cedar/book?at=x' })
    expect(parseReplyDraft(t, facts)).toEqual({ kind: 'ready', body: expect.stringContaining('$45') })
  })
  it('drops a reply with an invented price or link, a dash or a placeholder', () => {
    expect(parseReplyDraft(JSON.stringify({ reply: 'It is $30 today.' }), facts)).toBeNull()
    expect(parseReplyDraft(JSON.stringify({ reply: 'Book at https://evil.example' }), facts)).toBeNull()
    expect(parseReplyDraft(JSON.stringify({ reply: 'Yes \u2014 come by.' }), facts)).toBeNull()
    expect(parseReplyDraft(JSON.stringify({ reply: 'Hi {{name}}' }), facts)).toBeNull()
    expect(parseReplyDraft('not json', facts)).toBeNull()
  })
  it('hands the owner a message that is theirs', () => {
    expect(parseReplyDraft(JSON.stringify({ yours: 'They are asking for a refund.' }), facts)).toEqual({ kind: 'yours', why: 'They are asking for a refund.' })
  })
  it('puts the facts and the newest messages in the prompt', () => {
    const p = replyDraftPrompt(facts)
    expect(p).toContain('Service: Private session, 60 min, $45')
    expect(p).toContain('Them: How much is a session')
  })
})
