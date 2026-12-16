// THE ABOUT PAGE BODY under the Frequency design, served at /about. Built from the owner's design canvas
// "Frequency About page" (2026-12-16): a call to community, not a founding story.
//
// The shell lane owns the kit root (`[data-kit="site"]`), the header, the footer and the FX layer.
//
//   01 Hero       Circles, not walls. Bridges, not towers.
//   02 Gathered   round photos scattered on a flowing line, with three short lines between them.
//                 The photos carry no captions: the owner asked that nothing explain them.
//   03 Mission    one sentence over the sunset, the people at the railing left clear below it
//   04 Discs      two overlapping circles, circles and bridges, meeting at "together"
//   05 Team       Daniel and Emily with two round photos each, then the executive advisors
//   06 Questions  the answers /what-is-frequency, /vision and /the-lab send readers here for
//   07 Crew       the one paid step, to /pricing (owner 2026-12-02); no price is typed here
//
// The questions are read from the editor template's own block (lib/page-editor/templates/about.ts), so
// the words and the Lab's planning dates have one copy. Layout styles: .pa-about in site-pages-about.css.

import '@/app/themes/active/site-pages-a'
import '@/app/themes/active/site-pages-about'
import Link from 'next/link'
import { JsonLd } from '@/components/json-ld'
import { faqSchema } from '@/lib/jsonld'
import { data as aboutTemplate } from '@/lib/page-editor/templates/about'
import { SITE } from '../shared/links'
import { photo, photoImg } from '../shared/parts'

const at = (name: string) => `/images/about/${name}.jpg`

/** A landscape photo covering a tall phone band is drawn about twice as wide as the screen. */
const COVER = '(max-width: 760px) 200vw, 100vw'

/** The scattered photos. `cls` places each one; `drift` offsets its slow float from its neighbours. */
const GATHERED: { name: string; alt: string; sizes: string; drift: 0 | 1 | 2 }[] = [
  { name: 'parachute', alt: 'Adults holding a rainbow parachute on the grass', sizes: '(max-width: 760px) 65vw, 33vw', drift: 0 },
  { name: 'dance', alt: 'People dancing on the sand with the sun behind them', sizes: '(max-width: 760px) 52vw, 22vw', drift: 1 },
  { name: 'songs', alt: 'People singing around two guitar players above the ocean', sizes: '(max-width: 760px) 39vw, 19vw', drift: 2 },
  { name: 'dinner', alt: 'Friends of all ages around a long table under string lights', sizes: '(max-width: 760px) 77vw, 37vw', drift: 0 },
  { name: 'bowls', alt: 'A woman laughing behind a set of white singing bowls on the beach', sizes: '(max-width: 760px) 30vw, 14vw', drift: 1 },
  { name: 'fire', alt: 'A group of men standing around a fire at night', sizes: '(max-width: 760px) 65vw, 27vw', drift: 2 },
  { name: 'hoops', alt: 'People hula hooping on a green hill', sizes: '(max-width: 760px) 35vw, 18vw', drift: 0 },
  { name: 'writing', alt: 'A man and a woman writing on cushions in a garden', sizes: '(max-width: 760px) 41vw, 21vw', drift: 1 },
]

/** The ring around the huddle: photos already on the page, so they are decorative here. */
const RING = ['dinner', 'songs', 'hoops', 'fire', 'writing', 'bowls']

interface TeamMember {
  name: string
  role: string
  lead: string
  bio: string[]
  portrait: { src: string; alt: string }
  second: { src: string; alt: string }
}

const TEAM: TeamMember[] = [
  {
    name: 'Daniel Tyack',
    role: 'Founder',
    lead: 'Daniel calls himself the Janitor. He has the keys, he knows where the mop is, and he’d rather you had the microphone.',
    bio: [
      'He learned the job by showing up. For well over 500 days he sat down at Moonlight Beach at 6:30 in the morning, so anyone who came had someone to sit with.',
      'Before that came 14 years of running kids camps, here and in Russia, Ukraine and Poland, years of leading music in churches, and Salvage Custom, his own company building guitar pedalboards. He has guided more than 1,000 group meditations, and he still skates.',
    ],
    portrait: { src: photo('daniel-tyack.jpg'), alt: 'Daniel Tyack, smiling, in a palm-print shirt' },
    second: { src: at('daniel-skate'), alt: 'Daniel in midair over a skateboard at the skatepark' },
  },
  {
    name: 'Emily Rajcic',
    role: 'Chief Operating Officer',
    lead: 'Emily takes a big idea and turns it into something that runs on a Monday morning. Then she checks on the people running it.',
    bio: [
      'She was the first employee at VETS, a nonprofit for veterans, set up company-wide goals at Dr. Bronner’s, and was chief of staff to the CEO at The Good Face Project. Most recently she helped build a nonprofit for regenerative beekeeping from the ground up.',
      'There’s plenty off the clipboard too: more than ten years of teaching yoga, retreats she co-led for women, a swimwear brand she started herself, and a philosophy degree from UCLA.',
    ],
    portrait: { src: photo('boc-guide-emily.jpg'), alt: 'Emily Rajcic, laughing, holding the collar of a dark brown jacket' },
    // A class, not a person: there is no photo of Emily teaching yet, and no one else may stand in for her.
    second: { src: at('beach-yoga'), alt: 'A yoga class stretching on the beach behind a seagull' },
  },
]

const ADVISORS: { name: string; role: string; bio: string; photo: { src: string; alt: string } }[] = [
  {
    name: 'Bob Taylor',
    role: 'Founder, Taylor Guitars',
    bio: 'Bob started Taylor Guitars in 1974, when he was 19. In 2021 the owners handed the company to the people who work there. He also started the Ebony Project, which replants ebony trees in Cameroon with the communities who live there.',
    photo: { src: at('bob-taylor'), alt: 'Bob Taylor, in a dark red sweater, in front of stacked guitar wood' },
  },
  {
    name: 'Rick Barrera',
    role: 'Bestselling author and Fortune 500 growth strategist',
    bio: 'Rick has spent more than 30 years helping companies grow, from first-time founders to the Fortune 500. He has written twelve books, including the bestseller Overpromise and Overdeliver.',
    photo: { src: at('rick-barrera'), alt: 'Rick Barrera, in a gray jacket and blue shirt' },
  },
]

/** The template's one FAQ block. A missing block is a build-time surprise, so it throws rather than hides. */
function aboutQuestions(): { q: string; a: string }[] {
  const block = aboutTemplate.content.find((b) => b.props.id === 'ab-faq')
  const items = block?.props.items as { q: string; a: string }[] | undefined
  if (!items?.length) throw new Error('lib/page-editor/templates/about.ts lost its ab-faq questions')
  return items
}

/** The thin iridescent line that runs behind the photos and the team. */
function FlowLine({ id, viewBox, d }: { id: string; viewBox: string; d: string }) {
  return (
    <svg className="ab-flow" aria-hidden="true" viewBox={viewBox} preserveAspectRatio="none">
      <defs>
        <linearGradient id={id} x1="1" y1="0" x2="0" y2="1">
          <stop className="s1" offset="0" />
          <stop className="s2" offset=".5" />
          <stop className="s3" offset="1" />
        </linearGradient>
      </defs>
      <path d={d} fill="none" stroke={`url(#${id})`} strokeWidth="2" strokeOpacity=".55" />
    </svg>
  )
}

function Round({ src, alt, sizes, className, eager }: { src: string; alt: string; sizes: string; className?: string; eager?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the layout sizes its own round img (object-fit cover)
    <img className={className ? `ab-round ${className}` : 'ab-round'} loading={eager ? undefined : 'lazy'} decoding="async" {...photoImg(src, sizes)} alt={alt} />
  )
}

export function FrequencyAbout() {
  const questions = aboutQuestions()
  return (
    <div className="pa-page pa-about" data-motion-scope style={{ display: 'contents' }}>
      <section className="ab-hero" data-screen-label="01 Hero">
        {/* eslint-disable-next-line @next/next/no-img-element -- full-bleed hero, the page's LCP */}
        <img className="ab-bg" decoding="async" fetchPriority="high" {...photoImg(at('hero'), COVER)} alt="Dozens of people standing arm in arm in one big circle above the ocean" />
        <div className="ab-shade" />
        <div className="wrap">
          <h1>
            Circles, not walls. <span className="fq-iri-text">Bridges, not towers.</span>
          </h1>
          <div className="ab-hero-row">
            <p>This is a call to community. Come sit down, bring who you are, and help us bring people back together.</p>
            <a className="btn fq-iri-btn" href="#crew">
              Be part of the Crew
            </a>
          </div>
        </div>
      </section>

      <section className="ab-gathered" data-screen-label="02 Gathered">
        <div className="ab-scatter">
          <FlowLine
            id="ab-line-photos"
            viewBox="0 0 1440 1500"
            d="M1440 190 C1180 60 1080 420 900 610 S560 560 520 760 S-60 800 120 1090 S520 1180 620 1060 S820 1440 960 1250 S1220 900 1440 1180"
          />
          <div className="ab-gathered-tx">
            <h2>We’ve seen what happens when people gather.</h2>
            <p>Different rooms, different reasons, every kind of person. And every time, people remember they belong to each other.</p>
          </div>
          {GATHERED.map((g) => (
            <Round key={g.name} src={at(g.name)} alt={g.alt} sizes={g.sizes} className={`ab-at-${g.name} ab-drift ab-drift-${g.drift}`} />
          ))}
          <p className="ab-say ab-say-a">We were made for this.</p>
          <p className="ab-say ab-say-b">Come as you are.</p>
          <p className="ab-say ab-say-c">There’s room for you.</p>
        </div>
      </section>

      <section className="ab-mission" id="mission" data-screen-label="03 Mission">
        {/* eslint-disable-next-line @next/next/no-img-element -- full-bleed band, sized by .ab-bg */}
        <img className="ab-bg" loading="lazy" decoding="async" {...photoImg(at('sunset'), COVER)} alt="People standing together at a railing, watching a pink and orange sunset over the ocean" />
        <div className="ab-shade" />
        <div className="wrap">
          <h2>Our mission is to bring everyone together.</h2>
          <p>When people really connect, they start to heal. When they heal, they look after each other. That’s how a street gets better, then a town, then the world.</p>
          <p className="ab-serif">Sacred, not serious.</p>
        </div>
      </section>

      <section className="ab-build" data-screen-label="04 Circles and bridges">
        <div className="wrap">
          <div className="ab-discs">
            <span className="ab-disc ab-disc-b" aria-hidden="true" />
            <span className="ab-disc ab-disc-a" aria-hidden="true">
              <span className="ab-lens" />
            </span>
            <div className="ab-disc-tx ab-tx-a">
              <h2>We build circles.</h2>
              <p>Small groups near you, around something you already love. You come back, and the faces start to know yours.</p>
            </div>
            <p className="ab-together ab-serif">together</p>
            <div className="ab-disc-tx ab-tx-b">
              <h2>We build bridges.</h2>
              <p>Then we connect them. The studio, the men’s group, the dinner table, the shop on the corner. We help good people find each other.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="ab-team" id="team" data-screen-label="05 Team">
        <FlowLine id="ab-line-team" viewBox="0 0 1440 900" d="M760 -20 C740 160 560 200 560 420 S760 700 900 560 S1240 260 1460 420" />
        <div className="wrap">
          <h2 className="ab-h">The team.</h2>
          <div className="ab-two">
            {TEAM.map((m) => (
              <article className="ab-person" key={m.name}>
                <div className="ab-pair">
                  <Round src={m.portrait.src} alt={m.portrait.alt} sizes="(max-width: 760px) 75vw, 380px" className="ab-portrait" />
                  <Round src={m.second.src} alt={m.second.alt} sizes="(max-width: 760px) 41vw, 220px" className="ab-second" />
                </div>
                <h3>{m.name}</h3>
                <p className="ab-role">{m.role}</p>
                <p className="ab-lead">{m.lead}</p>
                {m.bio.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </article>
            ))}
          </div>
          <h2 className="ab-h ab-h-s">Executive advisors.</h2>
          <div className="ab-two">
            {ADVISORS.map((a) => (
              <article className="ab-advisor" key={a.name}>
                <Round src={a.photo.src} alt={a.photo.alt} sizes="(max-width: 760px) 75vw, 168px" />
                <div>
                  <h3>{a.name}</h3>
                  <p className="ab-role">{a.role}</p>
                  <p>{a.bio}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="ab-questions" id="questions" data-screen-label="06 Questions">
        <div className="wrap">
          <h2 className="ab-h ab-h-s">Good questions.</h2>
          <JsonLd data={faqSchema(questions)} />
          <div className="qa">
            {questions.map(({ q, a }) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="ab-crew" id="crew" data-screen-label="07 Crew">
        <span className="ab-rise" aria-hidden="true" />
        <div className="wrap ab-two">
          <div className="ab-crew-tx">
            <h2>Come be part of the Crew.</h2>
            <p className="ab-lead">Frequency runs on Crew. You’re the star of the show. We’re the ones setting up the chairs.</p>
            <p>It’s a framework built for you to succeed. Bring the thing you love, and we’ll help you gather people around it. Crew are the members who chip in, any amount they like, to keep the door open for everyone.</p>
            <div className="ab-ctas">
              <Link className="btn ab-btn-ink" href={SITE.pricing}>
                Join Crew
              </Link>
              <Link className="btn ab-btn-line" href={SITE.join}>
                Find your Circle
              </Link>
            </div>
          </div>
          <div className="ab-ring">
            <Round src={at('huddle')} alt="A big group hug, arms around each other’s shoulders" sizes="(max-width: 760px) 58vw, 350px" className="ab-huddle" />
            {RING.map((name, i) => (
              <Round key={name} src={at(name)} alt="" sizes="90px" className={`ab-spot ab-spot-${i}`} />
            ))}
            {Array.from({ length: 7 }, (_, i) => (
              <i key={i} className={`ab-dot ab-dot-${i}`} aria-hidden="true" />
            ))}
            <span className="ab-you">You</span>
          </div>
        </div>
      </section>
    </div>
  )
}
