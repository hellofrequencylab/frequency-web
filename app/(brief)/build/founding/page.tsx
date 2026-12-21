import type { Metadata } from 'next'
import Link from 'next/link'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { buildGate } from '../_library/gate'
import { BuildPanel, BuildShell } from '../_library/library-chrome'
import { readProposal, type Proposal } from './proposal'
import { Business, Personal, Season } from './calculators'
import './founding.css'

export const dynamic = 'force-dynamic'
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
  const { unit, plans, months, split, examples } = plan.model
  return (
    <BuildShell signedIn>
      <article className="fp-plan" id="overview">
        <nav aria-label="The Fifth Seat">
          <a href="#first-500">First 500</a>
          <a href="#business">Businesses</a>
          <a href="#ownership">Ownership</a>
          <a href="#calculator">Calculator</a>
          <a href="#launch">Launch</a>
          <a href="/build/file?f=Frequency-Ownership-Plan.pdf" download="Frequency-Ownership-Plan.pdf">Download PDF</a>
        </nav>
        <header className="fp-grid">
          <div>
            <span className="bl-tag">The Fifth Seat · Private proposal</span>
            <h1>What if we owned <em className="bl-iri-text">Frequency together?</em></h1>
            <Copy lines={plan.intro} />
            <div className="bl-acts">
              <a className="bl-btn bl-iri" href="#first-500">The First 500</a>
              <a className="bl-btn bl-ghost" href="#business">I run a business</a>
            </div>
            <small>This is a preview. Reservations and sales are closed.</small>
          </div>
          <div className="fp-photo" role="img" aria-label="Neighbors gathered outdoors in a meditation circle" />
        </header>
        <section id="first-500">
          <div className="fp-grid">
            <div>
              <span className="bl-tag">An invitation</span>
              <h2>The First <em className="bl-iri-text">500</em></h2>
              <Copy lines={plan.invite} />
            </div>
            <Personal unit={unit} />
          </div>
          <Cards cards={plan.steps} />
        </section>
        <section id="business" className="fp-grid">
          <div>
            <span className="bl-tag">For teachers, studios, venues and hosts</span>
            <h2>Founding <em className="bl-iri-text">businesses</em></h2>
            <Copy lines={plan.business} />
          </div>
          <Business unit={unit} plans={plans} />
        </section>
        <section id="ownership">
          <div className="fp-grid">
            <div><span className="bl-tag">Where we’re headed</span><h2>From an app to <em className="bl-iri-text">a place in town.</em></h2><Copy lines={plan.vision} /></div>
            <div><span className="bl-tag">Community ownership</span><h2>What would <em className="bl-iri-text">I own?</em></h2><Copy lines={plan.ownership} /></div>
          </div>
          <Cards cards={plan.roles} />
          <Questions items={plan.faqs} />
        </section>
        <section id="calculator">
          <span className="bl-tag">The Harvest · Example</span>
          <h2>Where does the <em className="bl-iri-text">money go?</em></h2>
          <p>After paying the bills, we’d set aside enough to cover {months} months of costs. Try changing the numbers to see how we’d split what’s left.</p>
          <Season months={months} split={split} examples={examples} />
          <p>How the community would use its share is still open. No one is promised a payment. The Women’s Council would direct Care funds through the Foundation.</p>
        </section>
        <section id="launch">
          <span className="bl-tag">Proposed launch · 2026 to 2027</span>
          <h2>Start with a <em className="bl-iri-text">free invitation.</em></h2>
          <Copy lines={plan.launch} />
          <Cards cards={plan.timeline} />
          <small>{plan.note}</small>
        </section>
        <section id="decisions">
          <span className="bl-tag">For the team</span>
          <h2>Before we <em className="bl-iri-text">launch</em></h2>
          <Questions items={plan.team} />
          <div className="bl-acts">
            <a className="bl-btn bl-iri" href="/build/file?f=Frequency-Ownership-Plan.pdf" download="Frequency-Ownership-Plan.pdf">Download the plan</a>
            <Link href="/build" className="bl-btn bl-ghost">Back to the library</Link>
          </div>
        </section>
      </article>
      <PrivatePageTracker page="/build/founding" />
    </BuildShell>
  )
}
