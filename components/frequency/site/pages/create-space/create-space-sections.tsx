// /launch-your-business, the sections below the builder: Sound familiar, Questions and the closing paid step. Server
// components, no script: the FAQ is native <details>. Copy started as the Claude Design prototype's
// (docs/design-systems/create-a-space). Styles: create-space.css, every class cs-.
//
// THE STRIP-DOWN (owner 2026-12-02, LIVE-2801): less copy, more space, creators and hosts first, one paid step at the
// end. The ten-tool Day one grid and the Free to operate band are cut, the FAQ keeps four questions, and the closing
// call is the shared Founding Year step (../feature-builder/paid-step.tsx). No price is typed here: /pricing reads
// the catalog.
import Image from 'next/image'
import { FqIcon } from '@/components/frequency/icon'
import { PaidStep } from '@/components/frequency/site/pages/feature-builder/paid-step'
import { openSpaceLine } from '@/lib/core/launch-dates'

const PAINS = [
  {
    pain: 'Bookings here, payments there, people in a group text.',
    way: 'A Space holds your page, your bookings, your payments and your people in one place.',
    src: '/create-a-space/photos/pain-1.jpg',
    alt: 'A small group talking in a bright room',
  },
  {
    pain: 'People come once, then disappear.',
    way: 'Your guest list stays with you, so you can welcome people back by name.',
    src: '/create-a-space/photos/pain-2.jpg',
    alt: 'People gathered under string lights at night',
  },
  {
    pain: 'Chasing Venmo after every session.',
    way: 'People sign up and pay when they book.',
    src: '/create-a-space/photos/pain-3.jpg',
    alt: 'A regular group mid-session at a studio',
  },
]

/** A function, so the cost answer reads the beta date when the page renders, not when the module loads. */
const faq = () => [
  {
    q: 'Is my site public while I build?',
    a: 'No. Your website, Spotlight and host profile stay a private draft that only you can see. They go public when you publish from the launch page, after you open the link or continue with Google.',
  },
  {
    q: 'How long does it really take?',
    a: 'About 12 minutes for most people. A few minutes here builds your Space, and the launch page covers your story, prices and first offering.',
  },
  {
    q: 'Does it cost anything to start?',
    // Read, never typed (owner 2026-12-02, LIVE-2903): joining is free, and a Space comes with Crew.
    a: `Joining is free. ${openSpaceLine()} Selling tickets, sessions or memberships starts at Business, and the pricing page has the details.`,
  },
  {
    q: 'Can I come back later?',
    a: 'Yes. Your draft saves as you go. Once you add your email, we keep it there too, so you can pick up on any device.',
  },
]

export function SoundFamiliar() {
  return (
    <section className="cs-sec cs-sec-rule" data-screen-label="03 Sound familiar" aria-labelledby="cs-familiar-h">
      <div className="cs-sec-in">
        <div className="cs-sec-intro">
          <span className="cs-sec-eyebrow">Sound familiar</span>
          <h2 id="cs-familiar-h" className="cs-sec-h">Good with people. Tired of the <em className="fq-iri-text">tabs.</em></h2>
        </div>
        <div className="cs-pains" role="region" aria-label="Why people leave their tabs behind" tabIndex={0}>
          {PAINS.map((c, i) => (
            <article key={c.pain} className={i === 0 ? 'cs-pain cs-pain-lead fq-iri-rim' : 'cs-pain'}>
              <div className="cs-pain-pic">
                <Image src={c.src} alt={c.alt} fill sizes={i === 0 ? '(max-width: 700px) 84vw, 640px' : '(max-width: 700px) 84vw, 480px'} style={{ objectFit: 'cover' }} />
                <div className="fq-grain" aria-hidden="true" />
                <div className="cs-pain-fade" aria-hidden="true" />
              </div>
              <div className="cs-pain-text fq-glass">
                <h3 className="cs-pain-h">{c.pain}</h3>
                <p className="cs-pain-p">{c.way}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Questions() {
  return (
    <section className="cs-sec" data-screen-label="06 Questions" aria-labelledby="cs-faq-h">
      <div className="cs-sec-in cs-faq">
        <div className="cs-sec-intro">
          <span className="cs-sec-eyebrow">Questions</span>
          <h2 id="cs-faq-h" className="cs-sec-h">Before you <em className="fq-iri-text">start.</em></h2>
        </div>
        <div className="cs-faq-list">
          {faq().map((f) => (
            <details key={f.q} className="cs-q">
              <summary className="cs-q-s">{f.q}<FqIcon name="plus" className="cs-q-i" /></summary>
              <p className="cs-q-a">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

/** The page's one paid step: Founding Year pricing, with the free path as a quiet link back to the builder. */
export function Closing() {
  return <PaidStep id="cs-close" title={<>Get paid. <em className="fq-iri-text">Keep your people.</em></>} freeHref="#get-started" freeLabel="Or start your Space free, above" />
}
