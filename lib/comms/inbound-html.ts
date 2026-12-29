// INBOUND HTML -> TEXT (EMAIL-123). Some mail clients send a reply as HTML only, with no text part
// (Apple Mail did, for a contact's reply on 2026-12-10). The parser used to fall back to the RAW html
// as the message "text", so the reply bridge forwarded the markup escaped as plain text (the agent saw
// `<html class="apple-mail...` plus the <style> block of our own quoted template) and the Conversations
// bubble showed the same source. This turns an html-only body into readable text and drops the quoted
// trail (the client's `<blockquote type="cite">` / Gmail `gmail_quote`), which for a reply to us is our
// own branded template. PURE + total; reuses the ReDoS-safe stripper from the web tool seam.

import { htmlToText } from '@/lib/ai/web'

/** Max characters kept, matching the parser's body cap. */
const MAX_BODY_CHARS = 20_000

// Where a client's quoted history starts inside an html body. String-level, no DOM. Every run inside a
// tag is bounded and stops at the next < (SEC-085): an open-ended [^>]* before class= let a crafted body of many unclosed <div
// tags cost quadratic time, and the html comes from anyone who can email us.
const MAX_ATTRS = 2_000
const HTML_QUOTE_START: RegExp[] = [
  new RegExp(`<div[^<>]{0,${MAX_ATTRS}}?class="[^"<>]{0,${MAX_ATTRS}}?\\bgmail_quote(?:_container)?\\b`, 'i'),
  /<blockquote[\s>]/i,
  new RegExp(`<div[^<>]{0,${MAX_ATTRS}}?id="(?:divRplyFwdMsg|appendonsend)"`, 'i'),
]
/** Quote markers are looked for in this much of the body; a quote starting later is kept as text. */
const QUOTE_SCAN_CHARS = 200_000

/** True when a string is markup rather than prose: a whole document, or a body built of tags. */
export function looksLikeHtml(s: string): boolean {
  const head = s.trimStart().slice(0, 200).toLowerCase()
  if (/^<(!doctype|html|head|body|meta)\b/.test(head)) return true
  return /^<(div|p|table|span)\b/.test(head) && /<\/(div|p|table|span)>/i.test(s)
}

/**
 * Readable text for an html email body. Cuts the quoted trail when real content precedes it (a
 * quote-only body keeps everything, so a message never blanks), turns block ends into line breaks,
 * strips every tag, style and comment, and decodes the common entities. Empty string when nothing
 * readable is left.
 */
export function inboundHtmlToText(html: string): string {
  let cut = html.length
  const scan = html.slice(0, QUOTE_SCAN_CHARS)
  for (const re of HTML_QUOTE_START) {
    const m = scan.match(re)
    if (m && m.index !== undefined && m.index < cut) cut = m.index
  }
  const head = cut < html.length ? htmlToText(html.slice(0, cut), MAX_BODY_CHARS) : ''
  const text = head || htmlToText(html, MAX_BODY_CHARS)
  // Apple Mail wraps each line in its own div, so collapse the runs of blank lines that leaves.
  return text
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
