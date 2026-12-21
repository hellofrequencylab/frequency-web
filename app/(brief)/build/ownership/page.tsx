import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import Image from 'next/image'
import { buildGate } from '../_library/gate'
import { chapterMetadata } from './chapters'
import { renderChapter } from './chapter-frame'
import { OwnershipCalculator } from './calculator'

export const metadata = { ...chapterMetadata('ownership'), robots: LINK_ONLY_ROBOTS }

export const dynamic = 'force-dynamic'

const seats = ['Operations', 'Mission', 'Leadership', 'Product', 'Members']

function FiveSeats() {
  return (
    <figure className="seat-flower" aria-label="Five board seats. Members elect the fifth director through their cooperative.">
      <svg viewBox="0 0 500 500" aria-hidden="true" fill="none">
        <circle cx="250" cy="250" r="221" stroke="var(--bstrong)" strokeDasharray="2 6" />
        {seats.map((name, i) => (
          <g key={name} transform={'rotate(' + (i * 72) + ' 250 250)'} stroke={i < 3 ? 'var(--wing-lift)' : i === 3 ? 'var(--sun)' : 'var(--aqua)'}>
            {Array.from({ length: 16 }, (_, n) => (
              <ellipse key={n} cx="250" cy={151 + n * 2.6} rx={73 + n * 3.3} ry={131 - n * 1.9}
                transform={'rotate(' + (n * 1.45 - 11) + ' 250 250)'} strokeWidth=".95" opacity={0.85 - n * 0.025} />
            ))}
            <circle cx="250" cy="29" r="7" fill="var(--void)" strokeWidth="2" />
          </g>
        ))}
        <circle cx="250" cy="250" r="47" fill="var(--void)" stroke="var(--bstrong)" />
        <text x="250" y="256" textAnchor="middle" fill="var(--strong)">20%</text>
        <text x="250" y="273" textAnchor="middle" fill="var(--muted)">CO-OP</text>
      </svg>
    </figure>
  )
}

function OwnershipBrief() {
  return (
    <>
      <header className="seat-intro">
        <div>
          <span className="bl-tag">Ownership target</span>
          <h1>The Fifth <em className="bl-iri-text">Seat</em></h1>
          <p>Women would lead Frequency. Members would own 20% together and elect the fifth director.</p>
          <dl className="seat-shares" id="council">
            <div>
              <dt><strong>60%</strong> Women founders</dt>
              <dd>The founding COO would lead operations. Four women earning 10% and buying 5% each could reach this goal.</dd>
            </div>
            <div>
              <dt><strong>20%</strong> Original founder</dt>
              <dd>The founder would start with 80%, lead product and brand, and transfer up to 60 percentage points to operating founders.</dd>
            </div>
            <div id="membership">
              <dt><strong>20%</strong> Members</dt>
              <dd>Membership would cost $25 once. One person, one vote. The co-op keeps 20% as it grows.</dd>
            </div>
          </dl>
        </div>
        <FiveSeats />
      </header>

      <section className="seat-outcome" id="pilot">
        <div className="seat-photo">
          <Image src="/brand/frequency/photos/boc-circle-sunset.jpg" alt="Neighbors seated in a Circle outdoors near sunset" loading="eager" fill sizes="(max-width: 760px) 100vw, 480px" />
        </div>
        <div>
          <h2>Shared <em>profits</em></h2>
          <p>For every $100 Frequency distributes to owners, $20 would go to the cooperative. Members decide how to use it. Selling Frequency requires approval from the board, Women’s Council and members.</p>
          <h3>The Encinitas pilot</h3>
          <p>A $1,000 sponsorship pays five local hosts $200 each. Twenty neighbors get to attend twice for free, with the same group both times.</p>
          <div className="bl-acts">
            <a className="bl-btn bl-iri" href="#numbers">Run the numbers</a>
          </div>
        </div>
      </section>

      <section className="seat-numbers" id="numbers" aria-label="Ownership calculator" tabIndex={-1}>
        <div className="seat-heading">
          <h2>Try a <em>season</em></h2>
          <a className="bl-btn bl-ghost" href="#pilot">Close calculator</a>
        </div>
        <p>Explore three months in the business. Payouts depend on earnings, cash and approval. This model uses sample numbers.</p>
        <OwnershipCalculator />
      </section>
    </>
  )
}

export default async function OwnershipPage() {
  const locked = await buildGate('ownership')
  if (locked) return locked
  return renderChapter('ownership', <OwnershipBrief />)
}
