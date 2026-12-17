import { describe, expect, it } from 'vitest'
import { previewCardUrl, previewEmailHtml, wantsPreviewCard } from './preview-email'

// EMAIL-125: the private preview card test, pure half.
describe('private preview card email', () => {
  it('points the picture at the claim link\'s own card route, and nowhere else', () => {
    expect(previewCardUrl('https://frequencylocal.com/events/claim/abcDEF123_token')).toBe('https://frequencylocal.com/events/claim/abcDEF123_token/card')
    expect(previewCardUrl('https://frequencylocal.com/events/claim/abcDEF123_token/')).toBe('https://frequencylocal.com/events/claim/abcDEF123_token/card')
    expect(previewCardUrl('https://frequencylocal.com/q/ab12cd')).toBeNull()
    expect(previewCardUrl('javascript:alert(1)//events/claim/abcDEF123_token')).toBeNull()
    expect(previewCardUrl('')).toBeNull()
    expect(previewCardUrl(null)).toBeNull()
  })

  it('shows the card only on the card arm\'s first note', () => {
    expect(wantsPreviewCard({ preview_variant: 'card' }, { reply_in_thread: false })).toBe(true)
    expect(wantsPreviewCard({ preview_variant: 'card' }, { reply_in_thread: true })).toBe(false)
    expect(wantsPreviewCard({ preview_variant: 'text' }, { reply_in_thread: false })).toBe(false)
    expect(wantsPreviewCard({}, { reply_in_thread: false })).toBe(false)
    expect(wantsPreviewCard(null, {})).toBe(false)
  })

  it('keeps every word of the text, puts the picture after the opener, and links it to the claim link', () => {
    const text = [
      'Hey Maya, your sound baths caught my eye.',
      "I'm Daniel. I made a private draft of how it could look.",
      'Want to take a peek? https://frequencylocal.com/q/ab12cd',
      'P.S. reply "no thanks" & you won\'t hear from me again: https://frequencylocal.com/u/x',
    ].join('\n\n')
    const html = previewEmailHtml(text, { src: 'https://frequencylocal.com/events/claim/tok12345/card', href: 'https://frequencylocal.com/q/ab12cd' })
    const opener = html.indexOf('your sound baths')
    const img = html.indexOf('<img')
    const next = html.indexOf('I&#39;m Daniel') >= 0 ? html.indexOf('I&#39;m Daniel') : html.indexOf("I'm Daniel")
    expect(opener).toBeGreaterThan(-1)
    expect(img).toBeGreaterThan(opener)
    expect(next).toBeGreaterThan(img)
    expect(html).toContain('src="https://frequencylocal.com/events/claim/tok12345/card"')
    expect(html).toContain('<a href="https://frequencylocal.com/q/ab12cd"><img')
    expect(html).toContain('&quot;no thanks&quot; &amp; you')
    expect(html).toContain('<a href="https://frequencylocal.com/u/x"')
    expect(html).not.toMatch(/<script|onerror|onload/i)
  })

  it('escapes anything in the text that looks like markup', () => {
    const html = previewEmailHtml('Hey <b>Maya</b>\n\n<img src=x onerror=alert(1)>', { src: 'https://a.example/c', href: 'https://a.example/q' })
    expect(html).toContain('&lt;b&gt;Maya&lt;/b&gt;')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })
})
