// EVERY LINK IN A PROJECT, ONE CLICK AWAY (owner ask 2026-12-02: "I want all the links in projects / deals
// to be clickable. The aim is to easily be able to pop open their event, website, socials, relevant links").
//
// A project's notes are plain text, often pasted from a business card or organizer research: "Web:
// https://...", "instagram.com/name", "Phone: 440-769-0101", "Claim link: https://.../events/claim/...".
// This pure module finds every link in that text and in the project's saved links, names each one by what
// it is (Website, Instagram, Claim link, Email, Call...), and drops repeats. No React, no IO.

type ProjectLinkKind =
  | 'claim'
  | 'event'
  | 'website'
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'linkedin'
  | 'tiktok'
  | 'x'
  | 'email'
  | 'phone'
  | 'link'

interface ProjectLink {
  href: string
  label: string
  kind: ProjectLinkKind
}

// A web address with or without its scheme: "https://a.com/x", "www.a.com", "instagram.com/name".
// Bare domains need one of these endings, so "e.g." or "Ste.102" never read as a site.
const TLDS = 'com|org|net|co|io|app|us|ca|me|art|studio|life|info|biz|edu|gov|ly|tv|fm|link|site|online|xyz|ai|health|yoga|coach|community|events|club'
const URL_RE = new RegExp(
  `(?:https?:\\/\\/[^\\s<>"'\\]]+|(?<![@\\w.-])(?:www\\.)?[a-z0-9][a-z0-9-]*(?:\\.[a-z0-9-]+)*\\.(?:${TLDS})\\b(?:\\/[^\\s<>"'\\]]*)?)`,
  'gi',
)
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const PHONE_RE = /(?<![\d/=&?-])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?![\d])/g
// An @handle counts only on a line that names its network ("Instagram: @name"); a bare @name in a note is
// as often a Frequency handle as anything else.
const HANDLE_RE = /(?<![\w./])@([a-z0-9._]{2,30})/gi
const HANDLE_NETWORKS: { word: RegExp; kind: ProjectLinkKind; base: string; label: string }[] = [
  { word: /instagram|\big\b/i, kind: 'instagram', base: 'https://instagram.com/', label: 'Instagram' },
  { word: /tiktok/i, kind: 'tiktok', base: 'https://www.tiktok.com/@', label: 'TikTok' },
  { word: /twitter|\bx\.com\b/i, kind: 'x', base: 'https://x.com/', label: 'X' },
]

/** Trailing sentence punctuation is not part of a link; an unmatched closing bracket is not either. */
function trimUrl(raw: string): string {
  let s = raw.replace(/[.,;:!?'"]+$/, '')
  while (s.endsWith(')') && (s.match(/\(/g)?.length ?? 0) < (s.match(/\)/g)?.length ?? 0)) s = s.slice(0, -1).replace(/[.,;:!?]+$/, '')
  return s
}

function hostOf(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return ''
  }
}

/** Name a web address by what it is. */
export function classifyUrl(href: string): { kind: ProjectLinkKind; label: string } {
  const host = hostOf(href)
  let path = ''
  try {
    path = new URL(href).pathname
  } catch {
    /* keep '' */
  }
  const tail = path.replace(/\/+$/, '').split('/').filter(Boolean)
  const handle = tail[0] ? decodeURIComponent(tail[0]).replace(/^@/, '') : ''
  if (/(^|\.)frequencylocal\.com$/.test(host) && /^\/events\/claim\//.test(path)) return { kind: 'claim', label: 'Claim link' }
  if (/(^|\.)frequencylocal\.com$/.test(host) && /^\/events\//.test(path)) return { kind: 'event', label: 'Event' }
  if (host === 'instagram.com') return { kind: 'instagram', label: handle ? `Instagram @${handle}` : 'Instagram' }
  if (host === 'facebook.com' || host === 'fb.com' || host === 'm.facebook.com') return { kind: 'facebook', label: handle ? `Facebook ${handle}` : 'Facebook' }
  if (host === 'youtube.com' || host === 'youtu.be') return { kind: 'youtube', label: tail[0]?.startsWith('@') ? `YouTube ${tail[0]}` : 'YouTube' }
  if (host === 'linkedin.com') return { kind: 'linkedin', label: 'LinkedIn' }
  if (host === 'tiktok.com') return { kind: 'tiktok', label: handle ? `TikTok @${handle}` : 'TikTok' }
  if (host === 'x.com' || host === 'twitter.com') return { kind: 'x', label: handle ? `X @${handle}` : 'X' }
  if (tail.length === 0) return { kind: 'website', label: host || href }
  return { kind: 'link', label: host ? `${host}/${tail.join('/')}`.slice(0, 48) : href.slice(0, 48) }
}

/** A comparable key: scheme, www, case and a trailing slash do not make a different link. */
function keyOf(href: string): string {
  return href
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '')
}

/**
 * Every link in a project: its saved links first (they carry a person's own label), then what its notes
 * hold, in the order written. Web addresses open as https, emails as mailto:, phone numbers as tel:.
 */
export function findProjectLinks(notes: string | null | undefined, saved: readonly { url: string; label?: string | null }[] = []): ProjectLink[] {
  const out: ProjectLink[] = []
  const seen = new Set<string>()
  const add = (link: ProjectLink) => {
    const key = link.kind === 'email' || link.kind === 'phone' ? link.href.toLowerCase() : keyOf(link.href)
    if (seen.has(key)) return
    seen.add(key)
    out.push(link)
  }

  for (const s of saved) {
    const url = (s.url ?? '').trim()
    if (!/^https?:\/\//i.test(url)) continue
    const named = classifyUrl(url)
    const label = (s.label ?? '').trim()
    add({ href: url, kind: named.kind, label: label || named.label })
  }

  const text = String(notes ?? '').slice(0, 20000)
  // Emails first, so their domains are never read as websites.
  const emails = new Set<string>()
  for (const m of text.matchAll(EMAIL_RE)) {
    const email = m[0].toLowerCase()
    emails.add(email)
    add({ href: `mailto:${email}`, kind: 'email', label: email })
  }
  for (const m of text.matchAll(URL_RE)) {
    const raw = trimUrl(m[0])
    if (!raw || [...emails].some((e) => e.endsWith(raw.toLowerCase()))) continue
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
    try {
      new URL(href)
    } catch {
      continue
    }
    const named = classifyUrl(href)
    add({ href, ...named })
  }
  for (const m of text.matchAll(PHONE_RE)) {
    const digits = m[0].replace(/\D/g, '')
    const tel = digits.length === 10 ? `+1${digits}` : `+${digits}`
    add({ href: `tel:${tel}`, kind: 'phone', label: m[0].trim() })
  }
  for (const line of text.split('\n')) {
    const net = HANDLE_NETWORKS.find((n) => n.word.test(line))
    if (!net) continue
    for (const m of line.matchAll(HANDLE_RE)) {
      add({ href: `${net.base}${m[1]}`, kind: net.kind, label: `${net.label} @${m[1]}` })
    }
  }
  return out
}
