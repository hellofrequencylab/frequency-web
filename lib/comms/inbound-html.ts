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

// Where a client's quoted history starts inside an html body. String-level, no DOM.
const HTML_QUOTE_START: RegExp[] = [
  /<div[^>]*class="[^"]*\bgmail_quote(?:_container)?\b[^"]*"[^>]*>/i,
  /<blockquote[\s>]/i,
  /<div[^>]*id="(?:divRplyFwdMsg|appendonsend)"[^>]*>/i,
]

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
  for (const re of HTML_QUOTE_START) {
    const m = html.match(re)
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
