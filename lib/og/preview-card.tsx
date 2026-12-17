/* eslint-disable @next/next/no-img-element -- Satori/ImageResponse renders raw elements; next/image cannot run inside an OG ImageResponse */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fetchRemoteImage } from '@/lib/og/remote-image'
import { loadStageFonts, STAGE_DISPLAY, STAGE_SANS } from '@/lib/og/load-stage-fonts'
import { cardResponse } from '@/lib/og/deliver'

// ── THE PRIVATE PREVIEW CARD (EMAIL-125, owner 2026-12-16) ──────────────────────────────────────
//
// The picture a founder outreach email shows an organizer of their own PRIVATE claim draft
// (lib/events/private-draft.ts): a phone-shaped card that reads like their Frequency event page, so
// they see what we made before they open the link. Owner: "make it look a little more like a
// Frequency event", "a little better spacing". It wears the members kit's light event header
// (app/themes/frequency/members-b.css, .fqm-evh): the sand page, the soft "Your private draft"
// banner, the rounded cover, the uppercase kicker, the Unbounded title, the date and place lines,
// the host byline and the pastel Publish button.
//
// CONSENT (LIVE-3252, LIVE-3263): the card says it is private, that only they can see it, that
// nothing is public until they publish, and where the photos came from. It shows no counts and no
// claims we cannot back (no followers, no attendees, no RSVP or tickets).
//
// The route supplies strings and one image url; this module reads no database. Satori rules as in
// lib/og/stage-card.tsx: every multi-child div is flex, every image is a data URL.

export const PREVIEW_CARD_SIZE = { width: 720, height: 1260 } as const

// The members kit's light theme as literals (Satori has no stylesheet).
const C = {
  page: '#F5EDE1', // --fq-sand-100
  frame: '#1E1B18', // --fq-ink
  strong: '#1E1B18',
  body: '#4D4945',
  muted: '#7C766F',
  faint: '#857767',
  link: '#A84A22', // --fq-terracotta-deep
  hair: 'rgba(30,27,24,0.22)',
  soft: 'linear-gradient(120deg, rgba(255,214,186,0.6) 0%, rgba(238,193,236,0.55) 34%, rgba(196,184,255,0.55) 66%, rgba(143,233,255,0.55) 100%)',
  pastel: 'linear-gradient(120deg, #EEC1EC 0%, #C4B8FF 36%, #A3D4FF 68%, #8FE9FF 100%)',
} as const

export interface PreviewCardInput {
  /** The event's title. */
  title: string
  /** The kicker over the title: "Sound healing · Leucadia". Empty for "Event". */
  kicker?: string | null
  /** The date line, strong: "Sat, Jan 2". */
  when?: string | null
  /** The time beside it, quiet: "7:00 to 8:30 PM PST". */
  time?: string | null
  /** Where: "Beacon's Beach". */
  place?: string | null
  /** The host's name, credited. */
  host?: string | null
  /** The host's own site, bare host ("sunsetsound.com"), where the photos and details came from. */
  sourceHost?: string | null
  /** The cover: the organizer's own photo (a remote https url), or null for the soft fallback. */
  coverUrl?: string | null
  /** False once the draft is gone (published, deleted or expired): the card then says so, no identity. */
  live: boolean
}

/** Cut a string on a word boundary near `max`, with an ellipsis. Pure. */
export function clampLine(text: string, max: number): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/** The title's size: Unbounded is wide, so it steps down with length. Pure. */
export function previewTitleSize(title: string): number {
  if (title.length <= 18) return 54
  if (title.length <= 34) return 46
  return 38
}

// Literal path, so @vercel/nft traces exactly this one file (see lib/og/site-mark.ts).
async function darkMarkDataUrl(): Promise<string | null> {
  try {
    const data = await readFile(join(process.cwd(), 'public/images', 'Frequency-Logo-Round-Icon.png'))
    return `data:image/png;base64,${data.toString('base64')}`
  } catch {
    return null
  }
}

function Icon({ kind, color }: { kind: 'when' | 'where'; color: string }) {
  return kind === 'when' ? (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </svg>
  ) : (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  )
}

export function previewCardElement(input: Omit<PreviewCardInput, 'coverUrl'> & { cover: string | null }, mark: string | null) {
  const title = clampLine(input.live ? input.title || 'Your event' : 'This preview is gone', 60)
  const kicker = clampLine((input.live && input.kicker) || 'Event', 40).toUpperCase()
  const banner = input.live
    ? { head: 'Your private draft', line: 'Only you can see this. Nothing is public until you publish it.' }
    : { head: 'Nothing to see here', line: 'This private draft was published or deleted.' }
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', backgroundColor: '#FFFDF9', padding: 18 }}>
      <div style={{ flex: 1, display: 'flex', borderRadius: 84, backgroundColor: C.frame, padding: 16 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', borderRadius: 70, backgroundColor: C.page, padding: '30px 30px 34px', overflow: 'hidden' }}>
          {/* The top bar: the Frequency mark and name. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '6px 10px 26px' }}>
            {mark ? <img src={mark} width={42} height={42} alt="" style={{ borderRadius: 9999 }} /> : null}
            <div style={{ display: 'flex', fontFamily: STAGE_DISPLAY, fontWeight: 700, fontSize: 26, letterSpacing: -0.5, color: C.strong }}>Frequency</div>
          </div>
          {/* The soft banner the claim page leads with. */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderRadius: 34, padding: '22px 26px', backgroundImage: C.soft, marginBottom: 26 }}>
            <div style={{ display: 'flex', fontFamily: STAGE_SANS, fontWeight: 700, fontSize: 26, color: C.strong }}>{banner.head}</div>
            <div style={{ display: 'flex', fontFamily: STAGE_SANS, fontWeight: 500, fontSize: 23, lineHeight: 1.4, color: '#3B3530' }}>{banner.line}</div>
          </div>
          {/* The cover, rounded like the event header's. */}
          <div style={{ display: 'flex', height: 340, borderRadius: 46, overflow: 'hidden', backgroundImage: C.soft }}>
            {input.live && input.cover ? (
              <img src={input.cover} width={628} height={340} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : null}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', padding: '34px 12px 0' }}>
            <div style={{ display: 'flex', fontFamily: STAGE_DISPLAY, fontWeight: 700, fontSize: 18, letterSpacing: 2.6, color: '#6B625A', marginBottom: 16 }}>{kicker}</div>
            <div style={{ display: 'flex', fontFamily: STAGE_DISPLAY, fontWeight: 700, fontSize: previewTitleSize(title), lineHeight: 1.06, letterSpacing: -2, color: C.strong, marginBottom: 28 }}>{title}</div>
            {input.live && input.when ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 16, fontFamily: STAGE_SANS, fontSize: 26 }}>
                <Icon kind="when" color={C.link} />
                <div style={{ display: 'flex', fontWeight: 700, color: C.strong }}>{input.when}</div>
                {input.time ? <div style={{ display: 'flex', fontWeight: 500, color: C.muted }}>{`· ${clampLine(input.time, 30)}`}</div> : null}
              </div>
            ) : null}
            {input.live && input.place ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 16, fontFamily: STAGE_SANS, fontWeight: 500, fontSize: 26, color: C.body }}>
                <Icon kind="where" color={C.muted} />
                <div style={{ display: 'flex' }}>{clampLine(input.place, 34)}</div>
              </div>
            ) : null}
            {input.live && input.host ? (
              <div style={{ display: 'flex', gap: 8, margin: '2px 0 0 48px', fontFamily: STAGE_SANS, fontWeight: 500, fontSize: 22, color: C.muted }}>
                <div style={{ display: 'flex' }}>Hosted by</div>
                <div style={{ display: 'flex', fontWeight: 700, color: C.strong }}>{clampLine(input.host, 30)}</div>
              </div>
            ) : null}
          </div>
          <div style={{ display: 'flex', flex: 1 }} />
          {input.live ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18, padding: '0 12px' }}>
              <div style={{ display: 'flex', gap: 18 }}>
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', height: 84, borderRadius: 9999, backgroundImage: C.pastel, fontFamily: STAGE_SANS, fontWeight: 700, fontSize: 28, color: C.strong }}>Publish it</div>
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', height: 84, borderRadius: 9999, border: `2px solid ${C.hair}`, fontFamily: STAGE_SANS, fontWeight: 500, fontSize: 28, color: C.strong }}>Delete it</div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', textAlign: 'center', fontFamily: STAGE_SANS, fontWeight: 500, fontSize: 20, lineHeight: 1.4, color: C.faint }}>
                {input.sourceHost
                  ? `Photos and details from ${clampLine(input.sourceHost, 40)}. Deletes itself in a month unless you publish.`
                  : 'Deletes itself in a month unless you publish.'}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/**
 * Render the preview card. Fetches the organizer's photo (fail-safe to the soft fallback) and never throws
 * on a missing image, so an email client's fetch can never hang or break. JPEG, through lib/og/deliver.ts.
 */
export async function previewCardResponse(input: PreviewCardInput): Promise<Response> {
  const [cover, mark, fonts] = await Promise.all([
    input.live && input.coverUrl ? fetchRemoteImage(input.coverUrl).catch(() => null) : Promise.resolve(null),
    darkMarkDataUrl(),
    loadStageFonts(),
  ])
  const { coverUrl: _c, ...rest } = input
  void _c
  return cardResponse(previewCardElement({ ...rest, cover }, mark), { ...PREVIEW_CARD_SIZE, fonts })
}
