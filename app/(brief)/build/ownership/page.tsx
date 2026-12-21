import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { buildGate } from '../_library/gate'
import { BuildShell } from '../_library/library-chrome'
import { OwnershipCalculator, PrintButton } from './calculator'
import './ownership.css'

const title = 'The Fifth Seat'
const description = 'A proposal for women to lead Frequency and members to own a fifth together.'

export const metadata: Metadata = {
  title, description, robots: LINK_ONLY_ROBOTS,
  openGraph: { title, description, url: '/build/ownership', type: 'article', siteName: 'Frequency', images: ['/brand/frequency/photos/boc-circle-sunset.jpg'] },
  referrer: 'strict-origin-when-cross-origin',
}

export const dynamic = 'force-dynamic'

const seats = ['Community', 'Operations', 'Finance', 'Daniel', 'Members']

function FiveSeats() {
  return (
    <figure className="seat-flower" aria-label="Five equal ownership shares. Three for women founders, one for Daniel and one for the cooperative.">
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
        <text x="250" y="273" textAnchor="middle" fill="var(--muted)">EACH</text>
      </svg>
    </figure>
  )
}

function OwnershipBrief() {
  return (
    <article className="seat" id="ownership">
      <header className="seat-intro">
        <div>
          <span className="bl-tag">Ownership proposal</span>
          <h1>The Fifth <em className="bl-iri-text">Seat</em></h1>
          <p>Women would lead Frequency. Members would own 20% together.</p>
          <dl className="seat-shares" id="council">
            <div>
              <dt><strong>60%</strong> Women founders</dt>
              <dd>Each founder holds 20% and one seat on the Women’s Council. With three of five votes, they choose the CEO and set the budget.</dd>
            </div>
            <div>
              <dt><strong>20%</strong> Daniel</dt>
              <dd>Daniel leads product and technology and holds the fourth seat.</dd>
            </div>
            <div id="membership">
              <dt><strong>20%</strong> Members</dt>
              <dd>Members elect the fifth director through their cooperative. One person, one vote. No investment required.</dd>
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
          <p>For every $100 Frequency pays out in profits, $20 goes to the cooperative. Members vote on how to spend it. Selling Frequency also requires their approval.</p>
          <h3>The Encinitas pilot</h3>
          <p>A $1,000 sponsorship pays five local hosts $200 each. Twenty neighbors get to attend twice for free, with the same group both times.</p>
          <div className="bl-acts">
            <a className="bl-btn bl-iri" href="#numbers">Run the numbers</a>
            <PrintButton />
          </div>
        </div>
      </section>

      <section className="seat-numbers" id="numbers" aria-label="Ownership calculator" tabIndex={-1}>
        <div className="seat-heading">
          <h2>Try a <em>season</em></h2>
          <a className="bl-btn bl-ghost" href="#pilot">Close calculator</a>
        </div>
        <p>These examples show what could happen over three months. Payouts depend on profits and approval.</p>
        <OwnershipCalculator />
      </section>
      <Link className="seat-back" href="/build">← Back to the library</Link>
    </article>
  )
}

export default async function OwnershipPage() {
  const locked = await buildGate('ownership')
  if (locked) return locked
  return (
    <BuildShell signedIn>
      <OwnershipBrief />
      <PrivatePageTracker page="/build/ownership" />
    </BuildShell>
  )
}
