/* eslint-disable @next/next/no-img-element -- Satori/ImageResponse renders raw elements; next/image cannot run inside an OG ImageResponse */
import { siteMarkDataUrl } from '@/lib/og/site-mark'
import { fetchRemoteImage } from '@/lib/og/remote-image'
import { loadStageFonts, STAGE_DISPLAY, STAGE_SANS } from '@/lib/og/load-stage-fonts'
import { cardResponse } from '@/lib/og/deliver'
import { zoneAbbrev } from '@/lib/time/zone'

// ── THE PRIVATE PREVIEW CARD (EMAIL-125, owner 2026-12-16) ──────────────────────────────────────
//
// The picture a founder outreach email shows an organizer of their own PRIVATE claim draft
// (lib/events/private-draft.ts): a phone-shaped card that reads like their Frequency event page, so
// they see what we made before they open the link. Owner: "make it look a little more like a
// Frequency event", "a little better spacing". It wears the members kit's light event header
// (app/themes/frequency/members-b.css, .fqm-evh) in today's cooled room: the canvas, the soft "Your private draft"
// banner, the rounded cover, the uppercase kicker, the Unbounded title, the date and place lines,
// the host byline and the pastel Publish button.
//
// CONSENT (LIVE-3252, LIVE-3263): the card says it is private, that only they can see it, that
// nothing is public until they publish, and where the photos came from. It shows no counts and no
// claims we cannot back (no followers, no attendees, no RSVP or tickets).
//
// The route supplies strings and one image url; this module reads no database. Satori rules as in
// lib/og/stage-card.tsx: every multi-child div is flex, every image is a data URL.

const PREVIEW_CARD_SIZE = { width: 760, height: 1360 } as const

// Today's Frequency light room as literals (Satori has no stylesheet): app/themes/frequency.css, the
// cooled canvas and the sky-to-aqua action. Owner 2026-12-16: no sand, that is the retired DAWN look.
const C = {
  page: '#F4F6F7', // --fq-bg-canvas, cooled
  strong: '#1E1B18', // --fq-ink
  body: '#4D4945',
  muted: '#7C766F',
  link: '#26636F', // --color-primary-strong, the daytime accent text step
  hair: 'rgba(30,27,24,0.22)', // --fq-border-strong
  soft: 'linear-gradient(120deg, rgba(163,212,255,0.45) 0%, rgba(143,233,255,0.4) 50%, rgba(163,232,212,0.4) 100%)', // --fq-pa-soft
  pastel: 'linear-gradient(120deg, #A3D4FF 0%, #8FE9FF 60%, #A3E8D4 100%)', // --fq-pa
} as const

// The handset (owner: "make the phone look more like a phone"): a metal rim, a black bezel, the island,
// a status bar, side buttons and the home bar.
const PHONE = { rim: 'linear-gradient(145deg, #5A5A5E 0%, #2A2A2C 40%, #1A1A1C 70%, #4A4A4E 100%)', bezel: '#0B0B0C', button: '#3A3A3E' } as const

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

/** The stored wall-clock start as "Sat, Jan 2" (stored times are the host's wall clock, read as UTC). Pure. */
function wallDate(iso: string | null): string | null {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function wallClock(iso: string | null): string | null {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return null
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
}

/** The card's date and time lines for an event: "Sat, Jan 2" and "7:00 PM to 8:30 PM PST". Pure. */
export function previewWhen(startsAt: string | null, endsAt: string | null, timeZone: string | null): { when: string | null; time: string | null } {
  const start = wallClock(startsAt)
  if (!start) return { when: wallDate(startsAt), time: null }
  const end = wallClock(endsAt)
  return { when: wallDate(startsAt), time: [end ? `${start} to ${end}` : start, zoneAbbrev(startsAt, timeZone)].filter(Boolean).join(' ') }
}

/** Cut a string on a word boundary near `max`, with an ellipsis. Pure. */
function clampLine(text: string, max: number): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/** The title's size: Unbounded is wide, so it steps down with length. Pure. */
function previewTitleSize(title: string): number {
  if (title.length <= 18) return 54
  if (title.length <= 34) return 46
  return 38
}

// The app bar's mark is the SANCTIONED white mark (lib/og/site-mark.ts) set on an ink disc, never a second
// logo file read from public/: check:build-fanout fails the deploy on any public/ file a function carries
// that its sanctioned list does not name, and the dark round icon is not on it (the 12-17 main outage).
async function markDataUrl(): Promise<string | null> {
  try {
    return await siteMarkDataUrl()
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

function StatusBar() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 74, padding: '0 46px 0 54px', position: 'relative' }}>
      <div style={{ display: 'flex', fontFamily: STAGE_SANS, fontWeight: 700, fontSize: 26, color: C.strong }}>9:41</div>
      {/* The island. */}
      <div style={{ position: 'absolute', top: 14, left: 229, width: 200, height: 54, borderRadius: 9999, backgroundColor: '#000000', display: 'flex' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <svg width="34" height="22" viewBox="0 0 34 22">
          <rect x="0" y="14" width="6" height="8" rx="1.5" fill={C.strong} />
          <rect x="9" y="10" width="6" height="12" rx="1.5" fill={C.strong} />
          <rect x="18" y="5" width="6" height="17" rx="1.5" fill={C.strong} />
          <rect x="27" y="0" width="6" height="22" rx="1.5" fill={C.strong} />
        </svg>
        <svg width="46" height="24" viewBox="0 0 46 24">
          <rect x="1" y="1" width="38" height="22" rx="6" fill="none" stroke={C.strong} strokeOpacity="0.45" strokeWidth="2" />
          <rect x="4" y="4" width="30" height="16" rx="3.5" fill={C.strong} />
          <rect x="41" y="8" width="4" height="8" rx="2" fill={C.strong} fillOpacity="0.45" />
        </svg>
      </div>
    </div>
  )
}

function previewCardElement(input: Omit<PreviewCardInput, 'coverUrl'> & { cover: string | null }, mark: string | null) {
  const title = clampLine(input.live ? input.title || 'Your event' : 'This preview is gone', 60)
  const kicker = clampLine((input.live && input.kicker) || 'Event', 40).toUpperCase()
  const banner = input.live
    ? { head: 'Your private draft', line: 'Only you can see this. Nothing is public until you publish it.' }
    : { head: 'Nothing to see here', line: 'This private draft was published or deleted.' }
  const side = (style: Record<string, number>) => (
    <div style={{ position: 'absolute', width: 8, borderRadius: 4, backgroundColor: PHONE.button, display: 'flex', ...style }} />
  )
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', backgroundColor: '#FFFFFF', padding: '20px 30px', position: 'relative' }}>
      {/* Side buttons, behind the rim: action and volume on the left, power on the right. */}
      {side({ left: 23, top: 190, height: 56 })}
      {side({ left: 23, top: 280, height: 100 })}
      {side({ left: 23, top: 400, height: 100 })}
      {side({ right: 23, top: 300, height: 150 })}
      <div style={{ flex: 1, display: 'flex', borderRadius: 104, backgroundImage: PHONE.rim, padding: 5 }}>
        <div style={{ flex: 1, display: 'flex', borderRadius: 99, backgroundColor: PHONE.bezel, padding: 16 }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', borderRadius: 84, backgroundColor: C.page, overflow: 'hidden' }}>
            <StatusBar />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '6px 30px 0' }}>
              {/* The app bar: the Frequency mark and name. */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '8px 10px 22px' }}>
                {mark ? (
                  <div style={{ display: 'flex', width: 42, height: 42, borderRadius: 9999, backgroundColor: C.strong }}>
                    <img src={mark} width={42} height={42} alt="" />
                  </div>
                ) : null}
                <div style={{ display: 'flex', fontFamily: STAGE_DISPLAY, fontWeight: 700, fontSize: 26, letterSpacing: -0.5, color: C.strong }}>Frequency</div>
              </div>
              {/* The soft banner the claim page leads with. */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderRadius: 32, padding: '22px 26px', backgroundImage: C.soft, marginBottom: 24 }}>
                <div style={{ display: 'flex', fontFamily: STAGE_SANS, fontWeight: 700, fontSize: 26, color: C.strong }}>{banner.head}</div>
                <div style={{ display: 'flex', fontFamily: STAGE_SANS, fontWeight: 500, fontSize: 23, lineHeight: 1.4, color: C.body }}>{banner.line}</div>
              </div>
              {/* The cover, rounded like the event header's. */}
              <div style={{ display: 'flex', height: 330, borderRadius: 44, overflow: 'hidden', backgroundImage: C.soft }}>
                {input.live && input.cover ? (
                  <img src={input.cover} width={618} height={330} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 25%' }} />
                ) : null}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', padding: '32px 12px 0' }}>
                <div style={{ display: 'flex', fontFamily: STAGE_DISPLAY, fontWeight: 700, fontSize: 18, letterSpacing: 2.6, color: C.muted, marginBottom: 16 }}>{kicker}</div>
                <div style={{ display: 'flex', fontFamily: STAGE_DISPLAY, fontWeight: 700, fontSize: previewTitleSize(title), lineHeight: 1.06, letterSpacing: -2, color: C.strong, marginBottom: 26 }}>{title}</div>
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
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '0 12px' }}>
                  <div style={{ display: 'flex', gap: 18 }}>
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', height: 84, borderRadius: 9999, backgroundImage: C.pastel, fontFamily: STAGE_SANS, fontWeight: 700, fontSize: 28, color: C.strong }}>Publish it</div>
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', height: 84, borderRadius: 9999, border: `2px solid ${C.hair}`, fontFamily: STAGE_SANS, fontWeight: 500, fontSize: 28, color: C.strong }}>Delete it</div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', textAlign: 'center', fontFamily: STAGE_SANS, fontWeight: 500, fontSize: 20, lineHeight: 1.4, color: C.muted }}>
                    {input.sourceHost
                      ? `Photos and details from ${clampLine(input.sourceHost, 40)}. Deletes itself in a month unless you publish.`
                      : 'Deletes itself in a month unless you publish.'}
                  </div>
                </div>
              ) : null}
            </div>
            {/* The home bar. */}
            <div style={{ display: 'flex', justifyContent: 'center', padding: '22px 0 18px' }}>
              <div style={{ display: 'flex', width: 230, height: 9, borderRadius: 9999, backgroundColor: C.strong }} />
            </div>
          </div>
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
    markDataUrl(),
    loadStageFonts(),
  ])
  const { coverUrl: _c, ...rest } = input
  void _c
  return cardResponse(previewCardElement({ ...rest, cover }, mark), { ...PREVIEW_CARD_SIZE, fonts })
}
