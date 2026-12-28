import { describe, expect, it } from 'vitest'
import {
  audienceWords,
  blocksFromText,
  checksLine,
  editorBlocks,
  editorChecks,
  editorDoc,
  findChoices,
  htmlForEditing,
  htmlForSaving,
  plainWords,
  saveWords,
  veraLineFor,
} from './email-editor-core'
import { emailAppTabOf, emailReviewHref, emailWriteHref } from './email-app-core'
import { NODE_ID_RE } from '@/lib/entity-blocks/node-tree'

// EMAIL-192 (canvas D3 / D4 / P3 / P4): the one editor's pure half.
describe('EMAIL-192 email editor', () => {
  it('reads a stored email as blocks and writes the blocks back one per row', () => {
    const doc = editorDoc([
      { nid: 'nheading001', type: 'heading', content: { text: 'Come sit with us' } },
      { nid: 'ntext000001', type: 'text', content: { text: 'Hi' } },
    ])
    expect(doc.rows.map((r) => r.id)).toEqual(['rheading001', 'rtext000001'])
    expect(editorBlocks(doc).map((b) => b.type)).toEqual(['heading', 'text'])
    expect(editorBlocks(null)).toEqual([])
  })
  it('turns an older plain email into Text blocks, one per paragraph, safely', () => {
    const blocks = blocksFromText('Hi <there>,\nline two\n\nSee you')
    expect(blocks).toHaveLength(2)
    expect(blocks[0].content?.text).toBe('Hi &lt;there&gt;,<br>line two')
    expect(blocks.every((b) => NODE_ID_RE.test(b.nid))).toBe(true)
    expect(new Set(blocks.map((b) => b.nid)).size).toBe(2)
  })
  it('shows a merge tag as a chip and saves it back as the tag', () => {
    const shown = htmlForEditing('Hi {{contact.first_name}}, welcome')
    expect(shown).toContain('class="tok"')
    expect(shown).toContain('first name')
    expect(htmlForSaving(shown)).toBe('Hi {{contact.first_name}}, welcome')
    expect(plainWords('a<br>b &amp; c')).toBe('a\nb & c')
  })
  it('finds blocks after a slash and offers Vera', () => {
    expect(findChoices('/ev').map((c) => c.type)).toEqual(['eventCard'])
    expect(findChoices('').length).toBeGreaterThan(8)
    expect(veraLineFor('ev', findChoices('ev'))).toBe('Ask Vera: write an event invite')
    expect(veraLineFor('something about parking', [])).toBe('Write about parking')
  })
  it('checks in the canvas words and counts what passed', () => {
    const blocks = [
      { nid: 'nimage00001', type: 'image', content: { src: 'https://x.test/a.jpg' } },
      { nid: 'nbutton0001', type: 'button', content: { label: 'Save my seat', url: 'nope' } },
    ]
    const checks = editorChecks({ subject: 'The first circle of the year', preheader: 'Sunday', blocks, server: { fix: [], look: [], kb: 38 } })
    expect(checks.find((c) => c.key === 'links')).toMatchObject({ state: 'fix', label: 'The link on "Save my seat" does not open', nid: 'nbutton0001' })
    expect(checks.find((c) => c.key === 'alt')).toMatchObject({ state: 'look', label: 'One photo has no description' })
    expect(checks.find((c) => c.key === 'subject-fit')?.label).toBe('Subject fits a phone (28 characters)')
    expect(checks.find((c) => c.key === 'size')?.label).toBe('Size is 38 KB. Gmail cuts off over 102 KB')
    expect(checksLine(checks)).toMatchObject({ state: 'fix', lead: '1 thing to fix' })
    const clean = editorChecks({ subject: 'Hi', preheader: 'There', blocks: [], server: { fix: [], look: [], kb: 20 } })
    expect(checksLine(clean)).toEqual({ state: 'pass', lead: `All ${clean.length} passed.`, rest: 'This is ready to send.' })
  })
  it('says the save words and the audience plainly', () => {
    expect(saveWords('saved')).toBe('Draft. Saved just now')
    expect(saveWords('offline')).toBe('You are offline. Changes are kept on this computer')
    expect(saveWords('offline', true)).toBe('Offline. Changes are kept')
    expect(audienceWords({})).toBe('Subscribed members')
    expect(audienceWords({ tag: 'vip' })).toBe('People tagged vip')
  })
  it('opens every writer door in the one editor', () => {
    expect(emailWriteHref('hq')).toBe('/spaces/hq/email/write')
    expect(emailWriteHref('hq', { edit: 'abc' })).toBe('/spaces/hq/email/write/abc')
    expect(emailWriteHref('hq', { start: 'event' })).toBe('/spaces/hq/email/write?start=event')
    expect(emailReviewHref('hq', 'abc')).toBe('/spaces/hq/marketing?open=abc')
    expect(emailAppTabOf('/spaces/hq/email/write/abc')).toBe('emails')
  })

  it('plainWords takes every tag out and decodes each entity once', () => {
    expect(plainWords('Hi <b>Sam</b><br>next')).toBe('Hi Sam\nnext')
    expect(plainWords('&amp;lt;b&amp;gt; &amp; &lt;3')).toBe('&lt;b&gt; & <3')
    expect(plainWords('<scr<script>ipt>alert(1)</script>')).not.toMatch(/<script/i)
  })
})
