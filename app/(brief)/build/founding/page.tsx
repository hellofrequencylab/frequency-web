import type { Metadata } from 'next'
import Link from 'next/link'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { buildGate } from '../_library/gate'
import { BuildPanel, BuildShell } from '../_library/library-chrome'
import { readProposal, type Proposal } from './proposal'
import { Season } from './calculators'
import { PrintButton } from './print-button'
import './founding.css'

export const dynamic = 'force-dynamic'
// Link previews reach people before the gate does, so they stay neutral (SCAN-1649): no ownership,
// payment or refund wording outside the invite.
const title = 'The Fifth Seat · Frequency library'
const description = 'A private chapter in the Frequency library. Sign in with an approved account.'
export const metadata: Metadata = {
  title, description, robots: LINK_ONLY_ROBOTS, referrer: 'no-referrer',
  openGraph: {
    title, description, type: 'article', siteName: 'Frequency', locale: 'en_US', url: '/build/founding',
    images: ['/brand/frequency/photos/day-meditation-circle.jpg'],
  },
  twitter: { card: 'summary_large_image', title, description, images: ['/brand/frequency/photos/day-meditation-circle.jpg'] },
}

function Copy({ lines }: { lines: string[] }) {
  return <>{lines.map((line) => <p key={line}>{line}</p>)}</>
}

function Cards({ cards }: { cards: Proposal['steps'] }) {
  return (
    <div className="fp-cards">
      {cards.map((card) => (
        <div key={card.title}>
          <span className="bl-tag">{card.eyebrow}</span>
          <h3>{card.title}</h3>
          <p>{card.body}</p>
        </div>
      ))}
    </div>
  )
}

// The board of five, read left to right. The last seat is the fifth seat: the one seatholders choose.
function Board({ seats }: { seats: Proposal['board']['seats'] }) {
  return (
    <ol className="fp-board" aria-label="The five seats on Frequency’s board">
      {seats.map((seat, i) => (
        <li key={seat.eyebrow + seat.title} data-fifth={i === seats.length - 1 || undefined}>
          <span className="fp-seat" aria-hidden="true">{i + 1}</span>
          <span className="bl-tag">{seat.eyebrow}</span>
          <h3>{seat.title}</h3>
          <p>{seat.body}</p>
        </li>
      ))}
    </ol>
  )
}

function Questions({ items }: { items: Proposal['faqs'] }) {
  return (
    <div className="fp-questions">
      {items.map((item) => (
        <details key={item.title}>
          <summary>{item.title}</summary>
          <Copy lines={item.copy} />
          {item.links.map((link) => <a key={link.href} href={link.href} rel="noreferrer">{link.label}</a>)}
        </details>
      ))}
    </div>
  )
}

export default async function FoundingPage() {
  const locked = await buildGate('founding')
  if (locked) return locked
  const plan = await readProposal()
  if (!plan) return (
    <BuildShell signedIn>
      <BuildPanel tag="Frequency library" title="Plan unavailable" actions={<Link href="/build">Back to the library</Link>}>
        <p>The draft could not be loaded. Please try again later.</p>
      </BuildPanel>
    </BuildShell>
  )
  const { unit, months, split, examples } = plan.model
  return (
    <BuildShell signedIn>
      <article className="fp-plan" id="overview">
        <nav aria-label="The Fifth Seat">
          <a href="#how">How it works</a>
          <a href="#first-500">The First 500</a>
          <a href="#board">The fifth seat</a>
          <a href="#money">The money</a>
          <a href="#launch">Launch</a>
          <a href="#questions">Questions</a>
          <PrintButton />
        </nav>
        <header className="fp-grid">
          <div>
            <span className="bl-tag">The Fifth Seat · Private proposal</span>
            <h1>What if we owned <em className="bl-iri-text">Frequency together?</em></h1>
            <Copy lines={plan.intro} />
            <div className="bl-acts">
              <a className="bl-btn bl-iri" href="#how">How it works</a>
              <a className="bl-btn bl-ghost" href="#first-500">The First 500</a>
            </div>
            <small>This is a preview. Reservations and sales are closed.</small>
          </div>
          <div className="fp-photo" role="img" aria-label="Neighbors gathered outdoors in a meditation circle" />
        </header>
        <section id="how">
          <span className="bl-tag">How it works</span>
          <h2>One seat. <em className="bl-iri-text">${unit}. One vote.</em></h2>
          <Cards cards={plan.basics} />
        </section>
        <section id="first-500">
          <span className="bl-tag">An invitation</span>
          <h2>The First <em className="bl-iri-text">500</em></h2>
          <Copy lines={plan.invite} />
          <Cards cards={plan.steps} />
        </section>
        <section id="board">
          <span className="bl-tag">Where the name comes from</span>
          <h2>Five seats on the board. <em className="bl-iri-text">The fifth is yours.</em></h2>
          <Copy lines={plan.board.copy} />
          <Board seats={plan.board.seats} />
          <Copy lines={plan.board.guard} />
        </section>
        <section id="money">
          <span className="bl-tag">Each season · Example</span>
          <h2>Where does the <em className="bl-iri-text">money go?</em></h2>
          <Copy lines={plan.money} />
          <Season months={months} split={split} examples={examples} />
          <small>{plan.moneyNote}</small>
        </section>
        <section id="launch">
          <span className="bl-tag">Proposed launch · 2026 to 2027</span>
          <h2>Start with a <em className="bl-iri-text">free reservation.</em></h2>
          <Copy lines={plan.launch} />
          <Cards cards={plan.timeline} />
          <small>{plan.note}</small>
        </section>
        <section id="questions">
          <span className="bl-tag">Questions</span>
          <h2>Good <em className="bl-iri-text">questions</em></h2>
          <Questions items={plan.faqs} />
          <details className="fp-team">
            <summary>For the team: what we decide before we take money</summary>
            <Questions items={plan.team} />
          </details>
          <div className="bl-acts">
            <Link href="/build" className="bl-btn bl-ghost">Back to the library</Link>
          </div>
        </section>
      </article>
      <PrivatePageTracker page="/build/founding" />
    </BuildShell>
  )
}
