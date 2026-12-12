// THE HOME PAGE BODY under the Frequency design: templates/website/Home.html, section by section, in the
// "site" kit's markup plus Home's own styles (.pa-home in app/themes/frequency/site-pages-a.css).
//
//   01 Hero       the Browse / Host switch, the location pill, the shared brand headline, the signature ticker
//   02 Fold       the vision told over a pinned stage of photos, ending in the two path doors
//   03 Story      three chapters per side (Find, Show up, Come back), with "Live this week"
//   07 Questions  the FAQ the page's FAQPage markup carries
//   06 Closer     the one paid step: Founding Year for a host, Crew for a member, free as a quiet link
//   Dock          the Browse / Host switch and that side's first step, pinned once the hero has gone
//
// THE STRIP-DOWN (owner, 2026-12-02): less copy, more space, every page ends on one paid membership step,
// and the pages speak to creators and hosts first. So Host is the first-paint side, the per-chapter
// "Join to..." link rows, the Pass it on chapter, the six-card Features grid, the Weave island and the
// separate beta band are gone, and the closer carries the offer. Prices are never typed here: the closer
// sends both readers to /pricing.
//
// THE BETA (owner, 2026-11-11): the beta runs through January 31, 2027; the official opening is January 1, 2027.
// The hero and beta band share the end date and the primary action goes to the beta entry. Feature links
// that only move down this page
// ("See how it works") and "Browse this week" (it opens the real list) stay navigation.
//
// The owner's call (2026-10-13): under Frequency, `/` renders the design's content, not the published
// page-editor document. DAWN still renders that document; app/page.tsx picks between them.
//
// SIDES. Every two-sided line renders both halves (`.p-only` / `.e-only`); the kit root's `data-side`,
// owned by the shell lane, hides one. The Browse / Host buttons carry `data-set` for the shell to act on.
//
// SAMPLE DATA REPLACED (../shared/data.ts): the hero pill's "San Diego · 48 Circles and events this week",
// the Find chapter's map, the "Live this week" strip and its map read the real calendar and the Spaces
// directory; with eight or more events a second strip runs the other way, as the design's does. The
// design's "212 people checked in at a Circle near you last week" has no public figure
// behind it; the stat shows the network's active Circle count instead, and drops out if that read fails.

import { FOUNDING_YEAR_PLAIN_LINE } from '@/lib/billing/founding-year'
import { FreeSpotlightButton } from '@/components/marketing/free-spotlight-button'
import '@/app/themes/active/site-pages-a'
import type { CSSProperties, ReactNode } from 'react'
import Link from 'next/link'
import { BETA_ENDS_DAY_LABEL, opensInHostsBeta } from '@/lib/core/launch-dates'
import { homeFaq } from '@/lib/marketing/quick-answers'
import { LAUNCH_SCHOOL_NAME, LAUNCH_SCHOOL_PATH, shownLaunchCount } from '@/lib/courses/launch-school'
import { FqIcon } from '@/components/frequency/icon'
import { getActiveCircleCount, getLaunchSchoolCount, getRankedSpaces, getWhatsOn, type SiteEvent } from '../shared/data'
import { SITE } from '../shared/links'
import { Acts, aura, Chapter, LocPill, optimizedPhoto, photo, photoImg, WhatsOnList } from '../shared/parts'

import { areaLabel } from '@/lib/onboarding/home-region'

import { HomeMotion } from './home-motion'

const HERO_BROLL = '/brand/frequency/broll/yoga-rave-uv-swirl-web.jpg'

const SIG = 'Gather like it matters.'

/** The shared beta label keeps the pill, band and closer on the same date. */
const BETA_UNTIL = `${BETA_ENDS_DAY_LABEL}, 2027`
const BETA_CTA = 'Join the beta'
/** The visitor's main hero button (LIVE-3273). */
const SEE_WEEK_CTA = 'See what’s happening this week'

/** The host path's button (owner 2026-12-01, Creator Beta "Real but light"): it opens the Space builder, and
 *  names the Creator Beta while that phase is open (renamed from the Hosts Beta, owner 2026-12-02, LIVE-2841). Read at revalidation, hourly. */
function hostsBetaCta(): string {
  return opensInHostsBeta(new Date()) ? 'Join the Creator Beta' : 'Open your Space'
}
/** LIVE-3663 (owner 2026-12-12: "I don't want people going to start a space from join creator beta. just the regular
 *  beta"): while the button names the beta it opens the regular beta sign-up, /join, not the Space builder. */
function hostsBetaHref(): string {
  return opensInHostsBeta(new Date()) ? SITE.join : SITE.createSpace
}

/** The fold's floating photos: [file, data-d depth, position + size]. Verbatim from the design. */
const FOLD_PHOTOS: [string, number, CSSProperties][] = [
  ['day-park-yoga.jpg', 1.4, { left: '4%', top: '14%', width: 'clamp(150px,17vw,260px)', aspectRatio: '3/4' }],
  ['night-string-lights-web.jpg', 0.7, { right: '6%', top: '8%', width: 'clamp(170px,20vw,300px)', aspectRatio: '4/3' }],
  ['gathering-03.jpg', 1.9, { left: '12%', bottom: '6%', width: 'clamp(140px,15vw,230px)', aspectRatio: '1' }],
  ['day-meditation-circle.jpg', 1.1, { right: '12%', bottom: '10%', width: 'clamp(150px,16vw,240px)', aspectRatio: '3/4' }],
  ['gathering-05.jpg', 2.4, { left: '40%', top: '4%', width: 'clamp(110px,11vw,170px)', aspectRatio: '1' }],
  ['night-yoga-rave-web.jpg', 1.6, { left: '46%', bottom: '2%', width: 'clamp(120px,12vw,190px)', aspectRatio: '4/3' }],
]

/** Both halves of a two-sided line. */
// The space between the two sides is for readers of the text alone (crawlers, screen readers reading
// both): the kit CSS hides one side, so on screen it costs nothing, and without it the home H1 was
// indexed as one run-on sentence ("...near you.Host local events...").
function Sided({ p, e }: { p: ReactNode; e: ReactNode }) {
  return (
    <>
      <span className="p-only">{p}</span>{' '}
      <span className="e-only">{e}</span>
    </>
  )
}

function LiveCard({ ev, hidden }: { ev: SiteEvent; hidden?: boolean }) {
  return (
    <Link className="lv-c" href={ev.href} aria-hidden={hidden || undefined} tabIndex={hidden ? -1 : undefined}>
      <span className="lv-i">
        <FqIcon name={ev.icon} />
      </span>
      <span className="lv-t">
        <small>{ev.when}</small>
        <b>{ev.title}</b>
        {ev.where && <em>{ev.where}</em>}
      </span>
      <i>{ev.tag}</i>
    </Link>
  )
}

export async function FrequencyHome() {
  const [on, ranked, circles, launchedRaw] = await Promise.all([getWhatsOn(12), getRankedSpaces(6), getActiveCircleCount(), getLaunchSchoolCount()])
  // Businesses launched through Launch School (owner 2026-12-07), hidden until it reaches the floor.
  const launched = shownLaunchCount(launchedRaw)
  const weekLine = on.thisWeek > 0 ? `${on.thisWeek} ${on.thisWeek === 1 ? 'event' : 'events'} this week` : null
  const strip = on.events.slice(0, 8)
  // The strip scrolls as a seamless loop (the track is two copies, translated -50%). With only a few
  // events a loop just repeats them in view, so a short list sits still instead.
  const loop = strip.length >= 4
  const strip2 = on.events.length >= 8 ? [...on.events.slice(4), ...on.events.slice(0, 4)].slice(0, 8) : []
  const listTitle = on.city ? `This week in ${areaLabel(on.city)}` : 'Coming up'
  const hostCta = hostsBetaCta()
  const hostHref = hostsBetaHref()

  return (
    <div className="pa-page pa-home" data-motion-scope style={{ display: 'contents' }}>
      <HomeMotion />
      {/* SCAN-1120: the hero photo is a CSS background, which the browser only discovers after the
          stylesheet parses. React hoists this link into <head> so the LCP image starts fetching with
          the document. Only the default side (experiences, the host side) is preloaded; the other is a
          stored choice. LIVE-2000: the href is the same optimizer rendition the kit CSS paints (1920
          wide, 1080 under 860px) so the preload and the background share one fetch. */}
      <link rel="preload" as="image" href={optimizedPhoto(HERO_BROLL, 1920)} media="(min-width: 861px)" fetchPriority="high" />
      <link rel="preload" as="image" href={optimizedPhoto(HERO_BROLL, 1080)} media="(max-width: 860px)" fetchPriority="high" />

      <section className="hero" data-time="night" data-night="uv" data-energy="charge" data-screen-label="01 Hero">
        <div className="bg p" />
        <div className="bg e" />
        <div className="fq-aura" style={aura(0.3)} />
        <div className="shade" />
        <div className="fq-grain" />
        <div className="wrap">
          <div className="h-top">
            <div className="h-ctl">
              <div className="sw big" role="group" aria-label="Browse or host">
                <span className="thumb" />
                <button type="button" data-set="p" aria-pressed="false">
                  Browse Community
                </button>
                <button type="button" data-set="e" aria-pressed="true">
                  Host Community
                </button>
              </div>
              {/* LIVE-3273: the pill promises this week's events, so it opens them. It used to open /join. */}
              <LocPill href={SITE.happening} city={areaLabel(on.city)} line={weekLine} action="See them" />
            </div>
          </div>
          <div className="h-main">
            {/* LIVE-3202: a label, not a link. It was a third door to /join beside the button and the town pill. */}
            <div className="beta-pill">
              <i className="fq-breathe" aria-hidden="true" />
              <span>
                Free while in beta <em aria-hidden="true">·</em> through {BETA_UNTIL}
              </span>
            </div>
            <h1 className="h-xl">
              Build circles, <em className="fq-iri-text">not walls.</em>
            </h1>
            <div className="h-foot">
              <div className="lede">
                <p className="e-only">
                  Your dates in one app, payments in another, your people in a group chat. Bring it all into one
                  place, and onto your town’s calendar.
                </p>
                <p className="p-only">
                  Want more people in your week? Find a class, a walk or a weekly Circle near you. Free to join.
                </p>
              </div>
              {/* One primary per side: a host opens the Space builder, a visitor sees what is on. */}
              <div className="ctas">
                <Link className="btn fq-iri-btn e-only" href={hostHref}>
                  {hostCta}
                </Link>
                {/* LIVE-3273 (owner pick 2026-12-08): the visitor's main button keeps the line above it and opens
                    this week's events, where a guest RSVPs with no account. Joining is the second button. */}
                <Link className="btn fq-iri-btn p-only" href={SITE.happening}>
                  {SEE_WEEK_CTA}
                </Link>
                <Link className="btn btn-ghost fq-iri-rim p-only" href={SITE.join}>
                  {BETA_CTA}
                </Link>
                {/* LIVE-3202: the free Spotlight is a host offer, so it shows on the Host side only. A visitor sees one button. */}
                <FreeSpotlightButton surface="home" className="e-only" />
              </div>
            </div>
          </div>
          <div className="h-sig" role="text" aria-label={SIG}>
            <div className="h-sig-track" aria-hidden="true">
              {[0, 1].map((run) => (
                <span className="h-sig-run" key={run}>
                  {[0, 1, 2, 3].map((i) => (
                    <span key={i} style={{ display: 'contents' }}>
                      <span className="fill">{SIG}</span>
                      <span className="fq-logo-icon fq-iridescent" />
                    </span>
                  ))}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="fold" id="fold" data-screen-label="02 Vision + choose your path">
        <div className="fold-stage">
          {FOLD_PHOTOS.map(([file, d, style]) => (
            <div className="fl-ph" data-d={d} style={style} key={file}>
              {/* A fold photo is never wider than 300px, so it is served from photos/sm (640px, ~50KB) and the
                  1600px original only to a screen that asks for more. Six full-size decodes were what made
                  the pinned stage stutter and arrive late on a phone. */}
              {/* PERF-015: a phone's 180px slot at 2x takes a 360px WebP (about 17KB, 103KB for all six
                  against 264KB at 640px). The <source> only adds that smaller candidate; the <img> keeps the
                  same JPEG set for anything that skips it. Static files cut with sharp, never the paid
                  optimizer. */}
              <picture>
                <source
                  type="image/webp"
                  srcSet={`${photo(`sm/${file.replace(/\.jpg$/, '-360.webp')}`)} 360w, ${photo(`sm/${file}`)} 640w, ${photo(file)} 1600w`}
                  sizes="(max-width:760px) 180px, 300px"
                />
                <img
                  loading="lazy"
                  decoding="async"
                  src={photo(`sm/${file}`)}
                  srcSet={`${photo(`sm/${file}`)} 640w, ${photo(file)} 1600w`}
                  sizes="(max-width:760px) 180px, 300px"
                  alt=""
                />
              </picture>
            </div>
          ))}
          <div className="fl-shade" />
          <div className="fl-txt fl-first" data-in="-1 -.5" data-out=".22 .3">
            <span className="label" style={{ justifyContent: 'center' }}>
              <b>Frequency</b>The vision
            </span>
            <p className="fl-big">
              Somewhere in your town, people are gathering <em className="fq-iri-text">on purpose.</em>
            </p>
          </div>
          <div className="fl-txt" data-in=".28 .36" data-out=".48 .54">
            <p className="fl-big">
              <Sided
                p={
                  <>
                    Find one near you. <em className="fq-iri-text">Come back if it feels right.</em>
                  </>
                }
                e={
                  <>
                    Make yours easy to find. <em className="fq-iri-text">Easier to come back to.</em>
                  </>
                }
              />
            </p>
          </div>
          <div className="fl-fork" data-in=".54 .62">
            <span className="label" style={{ justifyContent: 'center' }}>
              <b>Your move</b>Choose your path
            </span>
            <h2 className="h-l" style={{ textAlign: 'center', margin: '18px auto 0' }}>
              Where do you come in?
            </h2>
            <div className="pds">
              <div className="pdw l">
                <span className="pdg" />
                <Link className="pd l" href={SITE.join}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- decorative backdrop, sized by .pd img */}
                  <img loading="lazy" decoding="async" {...photoImg(photo('day-parachute-play.jpg'))} alt="" />
                  <span className="dk">Path one</span>
                  <b>I’m looking for an experience.</b>
                  <span className="dp">Circles, walks and events near you. Free to join.</span>
                  <span className="dg">{BETA_CTA} →</span>
                </Link>
              </div>
              <div className="pdw r">
                <span className="pdg" />
                <Link className="pd r" href={SITE.createSpace}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- decorative backdrop, sized by .pd img */}
                  <img loading="lazy" decoding="async" {...photoImg(photo('gathering-07.jpg'))} alt="" />
                  <span className="dk">Path two</span>
                  <b>I want to host an experience.</b>
                  <span className="dp">Teachers, studios, cafés and clubs. Put your next gathering in front of locals.</span>
                  {/* LIVE-3663: this door opens the builder, so it says so; it never names the beta. */}
                  <span className="dg">Open your Space →</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="sec" id="story" style={{ paddingBottom: 0 }} data-screen-label="03 Story">
        <div className="fq-aura" style={aura(0.25)} />
        <div className="wrap">
          <div className="label">
            <b>The story</b>
            <Sided p="Told from your side of the door" e="Told from behind the door" />
          </div>
        </div>

        <Chapter label="03a Find">
          <div>
            <span className="n">
              01 · <Sided p="Find" e="Be found" />
            </span>
            <h2 className="h-l">
              <Sided p="See what’s happening near you." e="Post once. Get found." />
            </h2>
            <p className="body-l p-only">One calendar for your town. Pick something you like and a time you’re free.</p>
            <p className="body-l e-only">
              Add your class, Circle or event once. It shows on your page and on the local calendar.
            </p>
            {/* One door, host side only: the Space builder, which needs no account (LIVE-1969). */}
            <Acts
              className="e-only"
              items={[{ href: SITE.createSpace, icon: 'space', title: 'Open your Space', sub: 'Your name, your look, your first offer. No account yet.' }]}
            />
          </div>
          <div className="chap-map">
            <div className="p-only" style={{ height: '100%' }}>
              <WhatsOnList mode="people" title={listTitle} events={on.events.slice(0, 6)} ok={on.ok} emptyHref={SITE.spaces} style={{ height: '100%' }} />
            </div>
            <div className="e-only" style={{ height: '100%' }}>
              <WhatsOnList
                mode="spaces"
                title={ranked.city ? `Spaces near you in ${ranked.city}` : 'Spaces on Frequency'}
                spaces={ranked.spaces}
                ok={ranked.ok}
                emptyHref={SITE.join}
                style={{ height: '100%' }}
              />
            </div>
          </div>
        </Chapter>

        <Chapter label="03b Show up" rev>
          <div className="photo fq-iri-rim" data-px=".08">
            {/* eslint-disable-next-line @next/next/no-img-element -- the kit sizes .photo img */}
            <img loading="lazy" decoding="async" className="p-only" {...photoImg(photo('day-parachute-play.jpg'))} alt="Adults playing with a parachute in a park" />
            {/* eslint-disable-next-line @next/next/no-img-element -- the kit sizes .photo img */}
            <img loading="lazy" decoding="async" className="e-only" {...photoImg(photo('gathering-07.jpg'))} alt="Guests arriving at a local venue" />
          </div>
          <div>
            <span className="n">
              02 · <Sided p="Show up" e="Open the door" />
            </span>
            <h2 className="h-l">
              <Sided p="Walk in. Check in." e="Know who came." />
            </h2>
            <p className="body-l p-only">Scan the code at the door and you’re in.</p>
            <p className="body-l e-only">One QR code at the door. See who’s new and greet them by name.</p>
          </div>
        </Chapter>

        <div className="lv" data-time="night" data-night="uv" data-energy="charge" data-screen-label="03x This week">
          <div className="fq-aura" style={aura(0.4)} />
          <div className="fq-grain" />
          <span className="rings big" data-px="-.18" aria-hidden="true" />
          <div className="wrap lv-head">
            <div>
              <span className="lv-live">
                <i className="fq-breathe" />
                Live this week
              </span>
              <h2 className="h-l">
                <Sided
                  p={
                    <>
                      This week, <em className="fq-iri-text">near you.</em>
                    </>
                  }
                  e={
                    <>
                      Your neighbors, <em className="fq-iri-text">already on here.</em>
                    </>
                  }
                />
              </h2>
            </div>
            <div className="lv-stat">
              {circles !== null && (
                <>
                  <b data-count={circles}>{circles.toLocaleString('en-US')}</b>
                  <span>active Circles on Frequency right now</span>
                </>
              )}
              <Link className="btn fq-iri-btn p-only" href={SITE.peopleNear}>
                Browse this week
              </Link>
              <Link className="btn fq-iri-btn e-only" href={SITE.createSpace}>
                Put yours on the calendar
              </Link>
              {launched !== null && (
                <>
                  <b data-count={launched}>{launched.toLocaleString('en-US')}</b>
                  <span>
                    businesses launched through <Link href={LAUNCH_SCHOOL_PATH}>{LAUNCH_SCHOOL_NAME}</Link>
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="wrap" style={{ position: 'relative', zIndex: 1, marginBottom: 28 }}>
            <WhatsOnList mode="people" title={listTitle} events={on.events} ok={on.ok} emptyHref={SITE.spaces} style={{ height: 'min(560px,72vh)' }} />
          </div>
          {strip.length > 0 && (
            <div className={loop ? 'lv-row' : 'lv-row still'}>
              <div className="lv-track">
                {strip.map((ev) => (
                  <LiveCard key={ev.id} ev={ev} />
                ))}
                {loop && strip.map((ev) => <LiveCard key={`${ev.id}-loop`} ev={ev} hidden />)}
              </div>
            </div>
          )}
          {/* The design's second strip runs the other way, starting further into the week. Only when there
              are enough real events that the two rows do not read as one list twice. */}
          {strip2.length > 0 && (
            <div className="lv-row rev" aria-hidden="true">
              <div className="lv-track">
                {[...strip2, ...strip2].map((ev, i) => (
                  <LiveCard key={`${ev.id}-r${i}`} ev={ev} hidden />
                ))}
              </div>
            </div>
          )}
        </div>

        <Chapter label="03c Come back">
          <div>
            <span className="n">
              03 · <Sided p="Come back" e="Bring them back" />
            </span>
            <h2 className="h-l">
              <Sided p="A regular time to gather." e="Turn first-timers into regulars." />
            </h2>
            <p className="body-l p-only">A weekly Circle gives you a reason to come back, and time to get to know people.</p>
            <p className="body-l e-only">
              Set a regular time, run a program or offer a membership. Your people always know what’s next.
            </p>
          </div>
          <div className="photo fq-iri-rim" data-px=".08">
            {/* eslint-disable-next-line @next/next/no-img-element -- the kit sizes .photo img */}
            <img loading="lazy" decoding="async" className="p-only" {...photoImg(photo('day-meditation-circle.jpg'))} alt="A circle of people sitting together outdoors" />
            {/* eslint-disable-next-line @next/next/no-img-element -- the kit sizes .photo img */}
            <img loading="lazy" decoding="async" className="e-only" {...photoImg(photo('gathering-09.jpg'))} alt="A regular group mid-session at a studio" />
          </div>
        </Chapter>
      </section>

      {/* 07 Questions: the same answers the page's FAQPage markup carries (SCAN-1112), in the kit's .qa rows. */}
      <section className="sec" id="questions" data-screen-label="07 Questions">
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>Questions</b>Asked and answered
            </div>
            <h2 className="h-l">Before you jump in.</h2>
          </div>
          <div className="qa">
            {homeFaq().map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 06 The closer is the page's one paid step (owner 2026-12-02): Founding Year for a host, Crew for a
          member. Free stays a quiet text link under it. No price is typed here; /pricing reads the catalog. */}
      <section className="closer" id="membership" data-time="night" data-night="uv" data-energy="charge" data-screen-label="06 Membership">
        <div className="bg" />
        <div className="fq-aura" style={aura(0.35)} />
        <div className="shade" />
        <div className="fq-grain" />
        <div className="wrap">
          <p className="label" style={{ justifyContent: 'center', color: 'var(--fq-text-muted)' }}>
            <Sided p="Crew" e="Founding Year" />
          </p>
          <h2 className="h-xl" style={{ marginTop: 22 }}>
            <Sided
              p={
                <>
                  Back the place <em className="fq-iri-text">you gather.</em>
                </>
              }
              e={
                <>
                  Get paid. <em className="fq-iri-text">Keep your people.</em>
                </>
              }
            />
          </h2>
          <p
            style={{
              color: 'var(--fq-text-body)',
              fontSize: 'clamp(var(--fq-text-h4),1.7vw,var(--fq-text-h3))',
              lineHeight: 1.55,
              maxWidth: '44ch',
              margin: '28px auto 0',
            }}
          >
            <Sided
              p="Crew is pay what you want. It keeps Frequency independent and gives you the tools to lead a group of your own."
              e={FOUNDING_YEAR_PLAIN_LINE}
            />
          </p>
          <div className="ctas">
            <Link className="btn fq-iri-btn e-only" href={SITE.pricing}>
              See Founding Year pricing
            </Link>
            <Link className="btn fq-iri-btn p-only" href={SITE.pricing}>
              Join Crew
            </Link>
          </div>
          <p className="closer-beta">
            <Link className="e-only" href={SITE.createSpace}>
              Or open your Space free
            </Link>
            <Link className="p-only" href={SITE.join}>
              Or join free
            </Link>
          </p>
        </div>
      </section>

      {/* The dock: the Browse / Host switch and that side's first step, pinned to the bottom once the hero
          has scrolled away (the shell's FX loop toggles `.on`). Below 560px the switch drops "Community" so
          the button fits a 375px phone. */}
      <div className="dock">
        <div className="sw" role="group" aria-label="Browse or host">
          <span className="thumb" />
          <button type="button" data-set="p" aria-pressed="false">
            <i />
            Browse<span className="dk-w"> Community</span>
          </button>
          <button type="button" data-set="e" aria-pressed="true">
            <i />
            Host<span className="dk-w"> Community</span>
          </button>
        </div>
        <Link className="btn fq-iri-btn e-only" href={hostHref}>
          {hostCta}
        </Link>
        <Link className="btn fq-iri-btn p-only" href={SITE.join}>
          {BETA_CTA}
        </Link>
      </div>
    </div>
  )
}
