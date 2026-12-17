// THE PRIVATE PREVIEW CARD TEST, the PURE half (EMAIL-125, owner 2026-12-16/17).
//
// A founder "private preview" note (lib/crm/founder-outreach-copy.ts) goes to an organizer we made a PRIVATE
// claim draft for. The owner chose a 50/50 test on a decision card: half the first notes show the draft as a
// picture inline (the "card" arm), half stay plain text (the "text" arm). The words are identical in both arms;
// the card arm only adds the picture after the opening paragraph, linked to the same tracked claim link. The
// arm is fixed per Deal at enroll (lib/crm/deal-enroll-core.ts previewVariant) and lives on the enrollment's
// context as `preview_variant`, so results split by it.
//
// The picture is /events/claim/<token>/card (app/events/claim/[token]/card/route.ts): it draws only a LIVE
// private draft, and a neutral "This preview is gone" card once it is published or deleted.

import { palette } from '@/lib/theme/palette'

const CLAIM_PATH = /\/events\/claim\/([A-Za-z0-9_-]{8,})\/?$/

/** The card picture for a raw claim link (`<site>/events/claim/<token>`), or null for anything else. Pure. */
export function previewCardUrl(claimLink: string | null | undefined): string | null {
  const raw = (claimLink ?? '').trim()
  if (!raw || !URL.canParse(raw)) return null
  const u = new URL(raw)
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  const m = CLAIM_PATH.exec(u.pathname)
  return m ? `${u.origin}/events/claim/${m[1]}/card` : null
}

/** True when this send is the card arm's first note: the enrollment drew 'card', and the step is a first
 *  note (not a reply in the thread). Pure. */
export function wantsPreviewCard(ctx: Record<string, unknown> | null | undefined, step: { reply_in_thread?: boolean | null }): boolean {
  return !!ctx && ctx.preview_variant === 'card' && !step.reply_in_thread
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** One paragraph's text as HTML: escaped, line breaks kept, bare links made clickable. */
function paragraphHtml(p: string): string {
  return escapeHtml(p)
    .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, `<a href="$1" style="color:${palette.text};">$1</a>`)
    .replace(/\n/g, '<br>')
}

/**
 * The card arm's HTML: the exact words of `text`, one <p> per paragraph, with the card picture after the
 * first paragraph (the opener about them), linked to `href` (the tracked claim link). Plain, like a note a
 * person wrote: no header, no footer chrome, no tracking pixel. Pure.
 */
export function previewEmailHtml(text: string, card: { src: string; href: string; alt?: string }): string {
  const paras = (text ?? '').replace(/\r\n/g, '\n').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  const p = (t: string, extra = '') => `<p style="margin:0 0 16px;${extra}">${paragraphHtml(t)}</p>`
  const img =
    `<p style="margin:8px 0 24px;"><a href="${escapeHtml(card.href)}">` +
    `<img src="${escapeHtml(card.src)}" width="300" alt="${escapeHtml(card.alt ?? 'Your private draft on Frequency')}" ` +
    `style="display:block;width:300px;max-width:100%;height:auto;border:0;border-radius:24px;"></a></p>`
  const body = paras.map((t, i) => (i === 0 ? `${p(t)}${img}` : p(t))).join('')
  return `<div style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:${palette.text};">${body}</div>`
}
