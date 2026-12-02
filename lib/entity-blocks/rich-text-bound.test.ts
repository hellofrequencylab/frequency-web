import { describe, expect, it } from 'vitest'
import { inlineHtmlToText, MAX_RICH_TEXT, sanitizeInlineHtml } from './block-content'
import { contentFromFields } from './contract/from-fields'

// EMAIL-104: a long email story was cut at 2,000 characters on save, with no warning.
describe('rich text bound', () => {
  const story = `${'Come closer. The longest night is coming. '.repeat(120)}The end of the story.`

  it('keeps a long story whole through sanitize and the plain-text projection', () => {
    expect(story.length).toBeGreaterThan(2000)
    expect(sanitizeInlineHtml(story).endsWith('The end of the story.')).toBe(true)
    expect(inlineHtmlToText(story).endsWith('The end of the story.')).toBe(true)
  })

  it('still bounds a runaway value', () => {
    expect(sanitizeInlineHtml('a'.repeat(MAX_RICH_TEXT + 500)).length).toBe(MAX_RICH_TEXT)
  })

  it('lets the text block schema accept what a save keeps', () => {
    expect(contentFromFields('text').safeParse({ text: sanitizeInlineHtml(story) }).success).toBe(true)
  })
})
