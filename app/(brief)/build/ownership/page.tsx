import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import Image from 'next/image'
import { buildGate } from '../_library/gate'
import { chapterMetadata } from './chapters'
import { renderChapter } from './chapter-frame'
import { OwnershipCalculator } from './calculator'
import { SPLIT, STAGES } from './ownership-model'

export const metadata = { ...chapterMetadata('ownership'), robots: LINK_ONLY_ROBOTS }

export const dynamic = 'force-dynamic'

// The five board seats. Seatholders elect the fifth director, which is where the proposal gets its name.
const seats = ['Operations', 'Mission', 'Leadership', 'Product', 'Seatholders']
const dayOne = STAGES.dayOne

function FiveSeats() {
  return (
    <figure className="seat-flower" aria-label="Five board seats. Seatholders elect the fifth director.">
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
        <text x="250" y="256" textAnchor="middle" fill="var(--strong)">{dayOne.commons}%</text>
        <text x="250" y="273" textAnchor="middle" fill="var(--muted)">COMMONS</text>
      </svg>
    </figure>
  )
}

function OwnershipBrief() {
  return (
    <>
      <header className="seat-intro">
        <div>
          <span className="bl-tag">Ownership proposal</span>
          <h1>The Fifth <em className="bl-iri-text">Seat</em></h1>
          <p>Frequency would be held in three rings: the Women’s Council, the Stewards who run it, and the people, who own {dayOne.commons}% together and elect the fifth director.</p>
          <p>This is a proposal. The numbers are samples. California counsel and a tax adviser review everything before any money is accepted.</p>
          <dl className="seat-shares" id="council">
            <div>
              <dt><strong>1 unit</strong> The Women’s Council</dt>
              <dd>Women lead first, by charter. Three to five women to start. They hold the Keeper Share: control, no money, never sold.</dd>
            </div>
            <div>
              <dt><strong>{dayOne.janitor}%</strong> The Stewards</dt>
              <dd>Up to seven owner-operators. On day one the Janitor, who started Frequency, holds all {dayOne.janitor}%. Other Stewards earn and buy units over time.</dd>
            </div>
            <div id="membership">
              <dt><strong>{dayOne.commons}%</strong> The people’s ring</dt>
              <dd>A cooperative would hold the Commons. It can only grow. A seat is $25 once. One person, one vote.</dd>
            </div>
          </dl>
        </div>
        <FiveSeats />
      </header>

      <section className="seat-outcome" id="season">
        <div className="seat-photo">
          <Image src="/brand/frequency/photos/boc-circle-sunset.jpg" alt="Neighbors seated in a Circle outdoors near sunset" loading="eager" fill sizes="(max-width: 760px) 100vw, 480px" />
        </div>
        <div>
          <h2>Each <em>season</em></h2>
          <p>First the reserve is filled: three months of costs. The rest splits four ways: {SPLIT.reinvest}% reinvested, {SPLIT.builders}% to the builders, {SPLIT.people}% as the People’s Share and {SPLIT.care}% to Care.</p>
          <h3>Why it’s called the Fifth Seat</h3>
          <p>The board has five directors. Seatholders elect the fifth. On a sale the people’s ring votes too, alongside the board and the Council.</p>
          <div className="bl-acts">
            <a className="bl-btn bl-iri" href="#numbers">Run the numbers</a>
          </div>
        </div>
      </section>

      <section className="seat-numbers" id="numbers" aria-label="Ownership calculator" tabIndex={-1}>
        <div className="seat-heading">
          <h2>Try a <em>season</em></h2>
          <a className="bl-btn bl-ghost" href="#season">Close calculator</a>
        </div>
        <p>Explore three months in the business. What a season shares depends on what it earns and on the reserve. This model uses sample numbers.</p>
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
