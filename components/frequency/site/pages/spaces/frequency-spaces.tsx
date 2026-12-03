// THE SPACES PAGE BODY under the Frequency design: templates/website/Spaces.html, in the "site" kit's
// markup. Served at /spaces.
//
// The shell lane owns the kit root, header, footer and FX layer. This body pins its own side to Spaces
// (`data-pa-side="e"`, the design's `data-lock="e"`), so the sun side colour holds whatever the visitor
// last chose on Home.
//
//   01 Hero        the host's pain (dates, payments and people in three places), one door to the builder
//                  and a quiet door back for someone looking for something to do
//   02 Your path   three photo chapters: Be found, Know who came, Bring them back
//   02x On the map the real directory in its STANDING order (../shared/data.ts)
//   03 Your type   the five kinds of Space, each to its /for door (SCAN-1017)
//   05 Questions   the FAQ the FAQPage JSON-LD carries, from the same array
//   06 Closer      the one paid step: Founding Year pricing, with free as a quiet text link
//
// THE STRIP-DOWN (owner, 2026-12-02): less copy, more space, one paid membership step at the end, hosts
// first. The buyers are solo and small-team teachers and hosts (yoga, breathwork, sound, dance, circles,
// coaches and healers), so the hero leads with their pain and the type cards name their practices. Cut:
// the Grow chapter, every per-chapter link row, the Features sheet, the builder guides and the free-only
// Keep going band. No price, fee or percentage is typed here: the closer sends hosts to /pricing.
//
// THE SHOWCASE (owner 2026-11-04): the path is full-bleed photo chapters with the words on glass; the
// first one shows a Space page in a real theme (the Nocturne kit renders in public/themes/midnight); the
// five kinds of Space are photo cards on a scroll-snap rail. Layout styles: .pa-show in
// site-pages-showcase.css.

import '@/app/themes/active/site-pages-a'
import '@/app/themes/active/site-pages-showcase'
import Link from 'next/link'
import { BETA_ENDS_DAY_LABEL } from '@/lib/core/launch-dates'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'
import { getRankedSpaces } from '../shared/data'
import { SITE } from '../shared/links'
import { JsonLd } from '@/components/json-ld'
import { faqSchema } from '@/lib/jsonld'
import { themePagePath } from '@/lib/themes/library'
import { aura, LocPill, photo, photoBg, photoImg, WhatsOnList } from '../shared/parts'
import { PhotoBgPreload } from '../shared/photo-bg-preload'
import { PLAN_STORY } from '@/lib/pricing/plan-story'

const BETA_UNTIL = `${BETA_ENDS_DAY_LABEL}, 2027`

/** Each kind links to its door (SCAN-1017): under the Frequency design nothing else on the site reached
 *  the /for pages. Venues have no door of their own, so their card opens the Spaces directory. */
const TYPES: { icon: FqIconName; kind: string; line: string; href: string; photo: string; alt: string }[] = [
  { icon: 'breath', kind: 'Studios', line: 'Yoga, dance and movement classes.', href: '/for/studios', photo: photo('gathering-05.jpg'), alt: 'An outdoor class on a lawn between houses' },
  { icon: 'contacts', kind: 'Coaches + practitioners', line: 'Breathwork, sound and bodywork.', href: '/for/coaches-and-healers', photo: '/images/site/sound-healing.jpg', alt: 'A practitioner smiling among singing bowls on the sand' },
  { icon: 'ticket', kind: 'Event hosts', line: 'Ecstatic dance, socials and sound baths.', href: '/for/event-hosts', photo: '/brand/frequency/broll/yoga-rave-glowsticks-web.jpg', alt: 'A crowd with glowsticks at a night event' },
  { icon: 'space', kind: 'Cafés + venues', line: 'A home base for local groups.', href: '/discover/spaces', photo: '/images/site/community-dinner.jpg', alt: 'Friends sharing a dinner on a patio under heaters' },
  { icon: 'gem', kind: 'Non Profits', line: 'Supporters, programs and donations.', href: '/for/nonprofits', photo: '/images/site/group-of-friends.jpg', alt: 'A group posing together after a community session' },
]

const QUESTIONS: [string, string][] = [
  ['One more app to manage?', 'It replaces a few. Your calendar, guest list, contacts and invites live in one Space.'],
  // The cost answer leads with the one Crew line (owner 2026-12-02, LIVE-2903), read from PLAN_STORY, never typed.
  ['What does it cost?', `${PLAN_STORY.crewSpace} Selling tickets and memberships starts at Business, and the pricing page has the Founding Year offer. One organization with chapters takes Network.`],
  ['Will you sell my members?', 'Never. Your contacts are yours.'],
  ['How do I rank higher?', 'Gather more often. Standing comes from how often you meet and who shows up, never from money.'],
]

/** One full-bleed photo chapter: the photo fills the band, the words sit on glass on one side. */
function ShowChapter({
  label,
  n,
  title,
  body,
  src,
  alt,
  rev,
  aside,
}: {
  label: string
  n: string
  title: string
  body: string
  src: string
  alt: string
  rev?: boolean
  aside?: React.ReactNode
}) {
  return (
    <div className={rev ? 'show-ch rev' : 'show-ch'} data-screen-label={label}>
      <div className="show-ph">
        {/* eslint-disable-next-line @next/next/no-img-element -- the band sizes its own img (object-fit cover) */}
        <img loading="lazy" decoding="async" {...photoImg(src, '100vw')} alt={alt} />
        <span className="show-scrim" />
        <span className="fq-grain" />
      </div>
      <div className="wrap show-in">
        <div className="show-panel fq-panel fq-iri-rim">
          <span className="n">{n}</span>
          <h2 className="h-l">{title}</h2>
          <p className="body-l">{body}</p>
        </div>
        {aside}
      </div>
    </div>
  )
}

/** A Space page in a real theme: the Nocturne kit's website and Spotlight renders, in the design system's
 *  browser frame and iPhone 390 by 844 frame. Pictures that already ship on the theme page; nothing drawn. */
function ThemePreview() {
  return (
    <figure className="show-prev">
      <div className="show-dv">
        <div className="show-bar" aria-hidden="true">
          <i />
          <i />
          <i />
          <u>yourstudio.com</u>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- sized by the frame */}
        <img loading="lazy" decoding="async" {...photoImg('/themes/midnight/shots/studios-site.jpg', '(max-width: 860px) 90vw, 40vw')} alt="A studio’s website in the Nocturne theme" />
      </div>
      <div className="show-ios" aria-hidden="true">
        <div className="show-ios-scr">
          {/* eslint-disable-next-line @next/next/no-img-element -- sized by the frame */}
          <img loading="lazy" decoding="async" {...photoImg('/themes/midnight/shots/studios-spot.jpg', '(max-width: 860px) 40vw, 16vw')} alt="" />
        </div>
      </div>
      <figcaption>
        <Link href={themePagePath('midnight')}>Nocturne theme →</Link>
      </figcaption>
    </figure>
  )
}

export async function FrequencySpaces() {
  // One name for the hero still: the preload and the background must ask for the same file (SCAN-1265).
  const heroPhoto = photo('night-string-lights-web.jpg')
  const ranked = await getRankedSpaces(6)
  return (
    <div className="pa-page pa-spaces pa-show" data-pa-side="e" data-motion-scope style={{ display: 'contents' }}>
      <section className="phero big" data-energy="charge" data-screen-label="01 Hero">
        <PhotoBgPreload src={heroPhoto} />
        <div className="bg" style={photoBg(heroPhoto)} />
        <div className="fq-aura" style={aura(0.3)} />
        <div className="shade" />
        <div className="fq-grain" />
        <div className="wrap">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>For spaces</span>
          </nav>
          <LocPill href="#map" city={ranked.city} line="Ranked by gathering, never by who paid" />
          <h1 className="h-xl">
            You’ve built a community. <em className="fq-iri-text">Let the people looking for one find it.</em>
          </h1>
          <p>
            Your schedule in one app, payments in another, your people in a group chat. One Space puts your classes, circles and events on the North County calendar.
          </p>
          <div className="ctas">
            <Link className="btn fq-iri-btn" href={SITE.createSpace}>
              Open your Space
            </Link>
            <Link className="btn btn-ghost fq-iri-rim" href={SITE.people}>
              Looking for something to do? →
            </Link>
          </div>
        </div>
      </section>

      <section className="sec show-path" data-screen-label="02 Your path">
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>How it works</b>Three steps
            </div>
            <h2 className="h-l">Post once. Get found. Keep them coming back.</h2>
          </div>
        </div>

        <ShowChapter
          label="02a Be found"
          n="01 · Be found"
          title="Post your class once."
          body="It shows on your page and on the local calendar, where people near you are already looking."
          src={photo('gathering-04.jpg')}
          alt="A Space set up for guests on a garden lawn"
          aside={<ThemePreview />}
        />

        <ShowChapter
          label="02b Open the door"
          rev
          n="02 · Open the door"
          title="Know who came."
          body="One QR code at the door. See who’s new and greet them by name."
          src={photo('gathering-02.jpg')}
          alt="Guests arriving at a beach gathering, arms up"
        />

        <ShowChapter
          label="02c Bring them back"
          n="03 · Bring them back"
          title="Turn first-timers into regulars."
          body="Set a weekly time, run a program or offer a membership. Your people always know what’s next."
          src={photo('gathering-09.jpg')}
          alt="A regular group in a big hug mid-session"
        />
      </section>

      <section className="sec" id="map" data-screen-label="02x On the map">
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>On the map</b>Standing, not ads
            </div>
            <h2 className="h-l">Spaces already gathering near you.</h2>
          </div>
          <WhatsOnList
            mode="spaces"
            title={ranked.city ? `Spaces near you in ${ranked.city}` : 'Spaces on Frequency'}
            spaces={ranked.spaces}
            ok={ranked.ok}
            emptyHref={SITE.createSpace}
            style={{ height: 'min(620px,78vh)' }}
          />
          <p className="body-l" style={{ marginTop: 20 }}>
            Ranked by how often they gather. Nobody can pay their way up.
          </p>
        </div>
      </section>

      <section className="sec" id="types" data-screen-label="03 For your type">
        <div className="fq-aura" style={aura(0.22)} />
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>For your type</b>Five kinds of Space
            </div>
            <h2 className="h-l">Built for the way you already gather.</h2>
          </div>
          <div className="g5 show-types">
            {TYPES.map((t) => (
              <Link className="pop" key={t.kind} href={t.href}>
                <span className="pglow" />
                <article className="pc">
                  <div className="ph">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the kit sizes .pc .ph img itself (object-fit cover) */}
                    <img loading="lazy" decoding="async" {...photoImg(t.photo, '(max-width: 860px) 70vw, 20vw')} alt={t.alt} />
                    <span className="fq-grain" />
                  </div>
                  <span className="ic">
                    <FqIcon name={t.icon} />
                  </span>
                  <span className="v">{t.kind}</span>
                  <h3>{t.line}</h3>
                </article>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="sec sec-next" data-screen-label="05 Questions">
        <div className="fq-aura" style={aura(0.22)} />
        <div className="wrap show-qa">
          <div className="sh">
            <div className="label">
              <b>Questions</b>The ones owners ask
            </div>
            <h2 className="h-l">Before you open.</h2>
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

      {/* 06 The closer is the page's one paid step (owner 2026-12-02): Founding Year pricing. Free stays a
          quiet text link under it. No price is typed here; /pricing reads the catalog. */}
      <section className="closer" id="membership" data-time="night" data-night="uv" data-energy="charge" data-screen-label="06 Membership">
        <div className="bg" />
        <div className="fq-aura" style={aura(0.35)} />
        <div className="shade" />
        <div className="fq-grain" />
        <div className="wrap">
          <p className="label" style={{ justifyContent: 'center', color: 'var(--fq-text-muted)' }}>
            Founding Year
          </p>
          <h2 className="h-xl" style={{ marginTop: 22 }}>
            Get paid. <em className="fq-iri-text">Keep your people.</em>
          </h2>
          <p style={{ color: 'var(--fq-text-body)', fontSize: 'clamp(var(--fq-text-h4),1.7vw,var(--fq-text-h3))', lineHeight: 1.55, maxWidth: '44ch', margin: '28px auto 0' }}>
            Business is for teachers and hosts who sell classes, tickets and memberships. Pay for your Founding Year by {BETA_UNTIL} to lock in the Founding price, and the Founding Member badge is yours for good.
          </p>
          <div className="ctas">
            <Link className="btn fq-iri-btn" href={SITE.pricing}>
              See Founding Year pricing
            </Link>
          </div>
          <p style={{ margin: '18px 0 0', fontSize: 'var(--fq-text-body-s)', color: 'var(--fq-text-muted)' }}>
            <Link href={SITE.createSpace}>Or open your Space free</Link>
          </p>
        </div>
      </section>
    </div>
  )
}
