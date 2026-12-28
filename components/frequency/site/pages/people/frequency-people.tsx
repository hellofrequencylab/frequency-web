// THE PEOPLE PAGE BODY under the Frequency design: templates/website/People.html, in the "site" kit's
// markup. Served at /the-community (see ../shared/links.ts for why not /people).
//
// The shell lane owns the kit root (`[data-kit="site"]`), the header, the footer and the FX layer. This
// body pins its own side to People (`data-pa-side="p"`), so the aqua side colour holds even when the
// visitor last chose Host Community on Home.
//
//   01 Hero       the pain line, the activities by name, one door to this week and a quiet host door
//   01x Stats     the network's real numbers (nothing when the read fails)
//   02 Your path  Find, Show up, Come back on the dotted timeline
//   04 Near you   this week's real calendar (../shared/data.ts)
//   06 Questions  the FAQ the FAQPage JSON-LD carries, from the same array (#first-night: the menus'
//                 "Your first gathering" link lands here)
//   07 Closer     the one paid step: Crew, to /pricing, with free as a quiet text link
//
// THE STRIP-DOWN (owner, 2026-12-02): less copy, more space, one paid membership step at the end. Signed-
// out visitors here are mostly event seekers, so the page names what they come for (yoga, sound baths,
// dance, circles, hikes) and the towns. Cut: the Pass it on step, the per-step link rows, the first-
// gathering cards (folded into the questions) and the Features chips. No price is typed here.
//
// PEOPLE AND PLACES (owner 2026-11-04): the hero is a collage of real gatherings, a photo marquee runs
// under it, and the path is a dotted timeline with each step's photo in a Circle. Layout styles: .pa-folk
// in site-pages-showcase.css.

import '@/app/themes/active/site-pages-a'
import '@/app/themes/active/site-pages-showcase'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { getActiveCircleCount, getWhatsOn } from '../shared/data'
import { SITE } from '../shared/links'
import { JsonLd } from '@/components/json-ld'
import { faqSchema } from '@/lib/jsonld'
import { aura, LocPill, photo, photoImg, WhatsOnList } from '../shared/parts'

const QUESTIONS: [string, string][] = [
  ['I don’t know anyone.', 'Coming alone is normal here. Message the Host before you go if you want to ask anything.'],
  ['What will it be like?', 'Every listing has the time, the place and what to bring. Join in, or tell the Host you’d rather watch first.'],
  ['I’m not spiritual, or not fit.', 'You don’t need to be either. There are walks, dance nights, art meetups and supper clubs too.'],
  ['Is it free?', 'Joining is free. Some Hosts charge for a class or a ticket, and the listing shows it before you pay.'],
]

/** The hero collage: four real gatherings, two of them in a Circle. */
const COLLAGE: { src: string; alt: string }[] = [
  { src: photo('day-meditation-circle.jpg'), alt: 'A circle of people sitting together on a clifftop' },
  { src: photo('gathering-11.jpg'), alt: 'Friends dancing together at an outdoor gathering' },
  { src: '/images/site/song-circle.jpg', alt: 'A song circle with a guitar on a rooftop' },
  { src: '/images/site/hula-hoop-party.jpg', alt: 'Hula hooping on a clifftop lawn' },
]

/** The marquee: people and places, decorative (every one of them is also said in words on the page). */
const MARQUEE = [
  photo('gathering-12.jpg'),
  '/images/site/kirtan-song-circle.jpg',
  '/images/site/breathwork-circle.jpg',
  '/images/site/adult-play.jpg',
  '/images/site/group-singing.jpg',
  '/images/site/mens-group.jpg',
  '/images/site/outdoor-group.jpg',
  '/images/site/hand-stand.jpg',
]

/** One stop on the timeline: the node on the dotted line, the words, and the step's picture. */
function Step({ label, n, children, media }: { label: string; n: string; children: ReactNode; media: ReactNode }) {
  return (
    <div className="folk-step" data-screen-label={label}>
      <span className="folk-node" aria-hidden="true">
        {n}
      </span>
      <div className="folk-tx">{children}</div>
      <div className="folk-media">{media}</div>
    </div>
  )
}

function Orb({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="folk-orb fq-iri-rim" data-px=".08">
      {/* eslint-disable-next-line @next/next/no-img-element -- the orb sizes its own img (object-fit cover) */}
      <img loading="lazy" decoding="async" {...photoImg(src, '(max-width: 860px) 80vw, 34vw')} alt={alt} />
      <span className="fq-grain" />
    </div>
  )
}

export async function FrequencyPeople() {
  const [on, circles] = await Promise.all([getWhatsOn(12), getActiveCircleCount()])
  const weekLine = on.thisWeek > 0 ? `${on.thisWeek} ${on.thisWeek === 1 ? 'event' : 'events'} this week` : null
  const showCircles = circles !== null && circles > 0
  return (
    <div className="pa-page pa-people pa-folk" data-pa-side="p" data-motion-scope style={{ display: 'contents' }}>
      <section className="phero big" data-energy="charge" data-screen-label="01 Hero">
        <div className="fq-aura" style={aura(0.24)} />
        <div className="fq-grain" />
        <div className="wrap folk-hero">
          <div>
            <nav className="crumbs" aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>For people</span>
            </nav>
            <LocPill href="#near" city={on.city} line={weekLine} />
            <h1 className="h-xl">
              A hundred contacts. <em className="fq-iri-text">No one to call on a Tuesday.</em>
            </h1>
            <p>
              Yoga, sound baths, breathwork, ecstatic dance, a Saturday hike. Find one this week in Encinitas, Carlsbad, Oceanside or Escondido. Free to join.
            </p>
            <div className="ctas">
              <a className="btn fq-iri-btn" href="#near">
                See this week
              </a>
              <Link className="btn btn-ghost fq-iri-rim" href={SITE.spaces}>
                I teach or host →
              </Link>
            </div>
          </div>
          <div className="folk-collage">
            {COLLAGE.map((c, i) => (
              // The two lead collage photos are the page's LCP (fc2 at 390, fc1 at 1280; 4.4 s on a slow phone,
              // SCAN-1265): high priority puts their requests ahead of the script bundle. The rest keep the default.
              <figure key={c.src} className={`fc fc${i + 1}${i === 0 ? ' fq-iri-rim' : ''}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- the collage sizes its own img */}
                <img decoding="async" fetchPriority={i < 2 ? 'high' : undefined} {...photoImg(c.src, '(max-width: 860px) 50vw, 26vw')} alt={c.alt} />
                <span className="fq-grain" />
              </figure>
            ))}
          </div>
        </div>
      </section>

      <div className="folk-marq" aria-hidden="true">
        {/* The track runs past both edges by design; it carries aria-hidden itself so the @overflow gate
            (test/e2e/overflow.spec.ts) reads it as the decorative bleed it is, not a clipped box. */}
        <div className="folk-marq-track" aria-hidden="true">
          {[...MARQUEE, ...MARQUEE].map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- decorative strip, sized by .folk-marq img
            <img key={`${src}-${i}`} loading="lazy" decoding="async" {...photoImg(src, '240px')} alt="" />
          ))}
        </div>
      </div>

      {(showCircles || on.thisWeek > 0) && (
        <section className="folk-stats" data-screen-label="01x Stats">
          <div className="wrap">
            {showCircles && (
              <div className="folk-stat">
                <b>{circles.toLocaleString('en-US')}</b>
                <span>active Circles on Frequency right now</span>
              </div>
            )}
            {on.thisWeek > 0 && (
              <div className="folk-stat">
                <b>{on.thisWeek.toLocaleString('en-US')}</b>
                <span>
                  {on.thisWeek === 1 ? 'event' : 'events'} this week{on.city ? ` in ${on.city}` : ''}
                </span>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="sec folk-path" data-screen-label="02 Your path">
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>How it goes</b>Three steps
            </div>
            <h2 className="h-l">Pick a thing. Show up. Come back if you liked it.</h2>
          </div>

          <div className="folk-line">
            <Step label="02a Find" n="01" media={<Orb src={photo('day-parachute-play.jpg')} alt="Adults playing with a parachute" />}>
              <span className="n">01 · Find</span>
              <h2 className="h-l">See what’s happening near you.</h2>
              <p className="body-l">Classes, dances and Circles from Oceanside to San Diego, on one calendar.</p>
            </Step>

            <Step label="02b Show up" n="02" media={<Orb src={photo('gathering-06.jpg')} alt="A regular group dancing together on a lawn" />}>
              <span className="n">02 · Show up</span>
              <h2 className="h-l">Walk in. Check in.</h2>
              <p className="body-l">Scan the code at the door and you’re in.</p>
            </Step>

            <Step label="02c Come back" n="03" media={<Orb src={photo('day-beach-hoop.jpg')} alt="Someone dancing on the beach" />}>
              <span className="n">03 · Come back</span>
              <h2 className="h-l">Same people, same time.</h2>
              <p className="body-l">A weekly Circle gives you a reason to return, and time to get to know people.</p>
            </Step>
          </div>
        </div>
      </section>

      <section className="sec sec-next" id="near" data-screen-label="04 Near you">
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>What’s happening near you</b>
              {on.city ? `${on.city} · this week` : 'This week'}
            </div>
            <h2 className="h-l">Things to do this week, with other people.</h2>
          </div>
          <WhatsOnList
            mode="people"
            title={on.city ? `This week in ${on.city}` : 'Coming up'}
            events={on.events}
            ok={on.ok}
            emptyHref={SITE.spaces}
            style={{ height: 'min(680px,80vh)' }}
          />
        </div>
      </section>

      {/* id="first-night": the menus' "Your first gathering" link (lib/frequency/site-nav.ts FIRST_NIGHT) lands here,
          since the first-gathering cards were folded into these questions in the 12-02 strip-down (LIVE-4955). */}
      <section className="sec sec-next" id="first-night" data-screen-label="06 Questions">
        <div className="fq-aura" style={aura(0.22)} />
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>Questions</b>The ones everyone asks
            </div>
            <h2 className="h-l">You’re not the only one wondering.</h2>
          </div>
          <JsonLd data={faqSchema(QUESTIONS.map(([q, a]) => ({ q, a })))} />
          <div className="qa">
            {QUESTIONS.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 07 The closer is the page's one paid step (owner 2026-12-02): Crew, to /pricing. Free stays a quiet
          text link under it. No price is typed here; /pricing reads the catalog. */}
      <section className="closer" id="membership" data-time="night" data-night="uv" data-energy="charge" data-screen-label="07 Membership">
        <div className="bg" />
        <div className="fq-aura" style={aura(0.35)} />
        <div className="shade" />
        <div className="fq-grain" />
        <div className="wrap">
          <p className="label" style={{ justifyContent: 'center', color: 'var(--fq-text-muted)' }}>
            Crew
          </p>
          <h2 className="h-xl" style={{ marginTop: 22 }}>
            Back the place <em className="fq-iri-text">you gather.</em>
          </h2>
          <p style={{ color: 'var(--fq-text-body)', fontSize: 'clamp(var(--fq-text-h4),1.7vw,var(--fq-text-h3))', lineHeight: 1.55, maxWidth: '44ch', margin: '28px auto 0' }}>
            Crew is pay what you want. It keeps Frequency independent and gives you the tools to start a Circle of your own.
          </p>
          <div className="ctas">
            <Link className="btn fq-iri-btn" href={SITE.pricing}>
              Join Crew
            </Link>
          </div>
          <p style={{ margin: '18px 0 0', fontSize: 'var(--fq-text-body-s)', color: 'var(--fq-text-muted)' }}>
            <Link href={SITE.join}>Or join free</Link>
          </p>
        </div>
      </section>
    </div>
  )
}
