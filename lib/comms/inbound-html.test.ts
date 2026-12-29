import { describe, expect, it } from 'vitest'
import { inboundHtmlToText, looksLikeHtml } from './inbound-html'
import { inboundBodyText, parseInboundMessage } from './inbound'

// The shape Apple Mail sent on 2026-12-10: an html-only reply quoting our branded template.
const APPLE_REPLY =
  '<html class="apple-mail-supports-explicit-dark-mode"><head><meta http-equiv="content-type" content="text/html; charset=utf-8"></head>' +
  '<body dir="auto">Hi Daniel, saw you on one of the community chats!&nbsp;<div><span>Thanks for saying hi &amp; taking a peep.</span></div>' +
  '<div><br id="lineBreakAtBeginningOfSignature"><div dir="ltr">With Love,<div>Anya&nbsp;</div></div>' +
  '<div dir="ltr"><br><blockquote type="cite">On Dec 10, 2026, at 6:38 PM, Daniel Tyack &lt;hello@send.frequencylocal.com&gt; wrote:<br></blockquote></div>' +
  '<blockquote type="cite"><meta charset="UTF-8"><style>body { -webkit-text-size-adjust: 100%; } [data-fq="fq-wrap"] { padding: 0 }</style>' +
  '<div style="display:none">A quick hello from Daniel at Frequency.</div></blockquote></div></body></html>'

describe('inboundHtmlToText (EMAIL-123)', () => {
  it('turns an html-only Apple Mail reply into readable text without the quoted template', () => {
    const text = inboundHtmlToText(APPLE_REPLY)
    expect(text).toContain('Hi Daniel, saw you on one of the community chats!')
    expect(text).toContain('Thanks for saying hi & taking a peep.')
    expect(text).toContain('Anya')
    expect(text).not.toMatch(/[<>]/)
    expect(text).not.toContain('data-fq')
    expect(text).not.toContain('A quick hello from Daniel')
    expect(text).not.toContain('wrote:')
  })

  it('keeps a quote-only body rather than blanking it', () => {
    expect(inboundHtmlToText('<blockquote type="cite">only quoted</blockquote>')).toBe('only quoted')
  })

  it('tells markup from prose', () => {
    expect(looksLikeHtml(APPLE_REPLY)).toBe(true)
    expect(looksLikeHtml('<div>hi</div>')).toBe(true)
    expect(looksLikeHtml('Hey, <3 this. See you Friday')).toBe(false)
    expect(looksLikeHtml('Plain reply\n> quoted')).toBe(false)
  })
})

describe('inboundBodyText', () => {
  it('prefers a real text part', () => {
    expect(inboundBodyText('plain words', '<p>html words</p>')).toBe('plain words')
  })
  it('converts html when the text part is missing or is itself markup', () => {
    expect(inboundBodyText(null, APPLE_REPLY)).toContain('Hi Daniel')
    expect(inboundBodyText(APPLE_REPLY, null)).not.toContain('<html')
  })
  it('is null when nothing is readable', () => {
    expect(inboundBodyText('', '')).toBeNull()
    expect(inboundBodyText(undefined, '<p> </p>')).toBeNull()
  })
  it('the parser never records raw html as the message text', () => {
    const parsed = parseInboundMessage({ data: { from: 'a@b.com', html: APPLE_REPLY } })
    expect(parsed!.text).not.toMatch(/<html|<style|<meta/)
  })
})

describe('inboundHtmlToText on a crafted body (SEC-085)', () => {
  it('reads a body of thousands of unclosed div tags quickly', () => {
    const body = '<div class="x '.repeat(20_000) + 'hello'
    const t = performance.now()
    inboundHtmlToText(body)
    expect(performance.now() - t).toBeLessThan(1_500)
  })

  it('still cuts the Gmail and Outlook quote trails', () => {
    expect(inboundHtmlToText('<div>Yes please</div><div dir="ltr" class="gmail_quote gmail_quote_container">On Mon, Dan wrote: old</div>')).toBe('Yes please')
    expect(inboundHtmlToText('<p>Sounds good</p><div id="divRplyFwdMsg">From: Dan</div>')).toBe('Sounds good')
  })
})
