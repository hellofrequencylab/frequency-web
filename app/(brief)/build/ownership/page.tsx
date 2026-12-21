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
const description = 'A proposal for shared ownership at Frequency. Explore the roles, run the numbers and see the Encinitas pilot.'

export const metadata: Metadata = {
  title, description, robots: LINK_ONLY_ROBOTS,
  openGraph: { title, description, url: '/build/ownership', type: 'article', siteName: 'Frequency', images: ['/brand/frequency/photos/boc-circle-sunset.jpg'] },
  referrer: 'strict-origin-when-cross-origin',
}

export const dynamic = 'force-dynamic'

const seats = [
  ['Community', 'A woman cofounder leads the relationship with hosts, Circles and neighbors.'],
  ['Operations', 'A woman cofounder runs delivery, hiring and the quality of the experience in each city.'],
  ['Finance', 'A woman cofounder oversees the budget, reserves, pay and financial reporting.'],
  ['Daniel', 'The founding product lead stewards the technology, brand and vision.'],
  ['Members', 'A cooperative holds this share. Its members elect and can recall their director.'],
]

const decisions = [
  ['Day to day', 'Chief executive', 'She hires, signs contracts and spends within the approved budget. She can say no to Daniel.'],
  ['Direction', '3 of 5 directors', 'Set strategy, pricing and budget. Hire or remove the chief executive. The three women can carry a decision together.'],
  ['Changing the deal', '4 of 5 + member consent', 'Require a separate cooperative vote for a sale, core software transfer, new shares, major debt, or changes to mission, privacy and member rights. Keep all required shareholder approvals.'],
  ['A mission concern', 'One 14-day review', 'Daniel can call for a written review. The board still decides. This right ends with the handoff, no later than year seven.'],
]

const pilot = [
  ['01–14', 'Agree on the terms', 'Map current ownership, promises and software rights. Ask the three women what authority, pay and risk they would accept. Secure $1,000 in sponsorship for places and budget administration separately.'],
  ['15–35', 'Invite 20 neighbors', 'Contract with five hosts. Each reserves four places on two dates for $200 total. Offer both dates together, use a fair waitlist and hold all first visits by day 35.'],
  ['36–77', 'See who comes back', 'Pay every host on time. With permission, count second visits and a voluntary third visit within 42 days of each first visit. Run the paid program on a separate budget.'],
  ['78–90', 'Let the group decide', 'Publish aggregate results, host earnings and cost per return. Ask members what to change. Repeat only if the hosts agree and the next round is funded.'],
]

function FiveSeats() {
  return (
    <figure className="seat-flower" aria-label="Five equal ownership shares. Three for women founders, one for Daniel and one for the cooperative.">
      <svg viewBox="0 0 500 500" aria-hidden="true" fill="none">
        <circle cx="250" cy="250" r="221" stroke="var(--bstrong)" strokeDasharray="2 6" />
        {seats.map(([name], i) => (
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
          <p>What if the people who keep showing up for each other owned a piece of Frequency?</p>
          <p>Three women would lead the company. Daniel would hold a fourth seat. The fifth would belong to the community. You could help choose who sits there even if you never invest.</p>
          <div className="bl-acts">
            <a className="bl-btn bl-iri" href="#numbers">Run the numbers ↓</a>
            <PrintButton />
          </div>
        </div>
        <FiveSeats />
      </header>

      <nav className="seat-nav" aria-label="Ownership proposal">
        <a href="#council">Council</a><a href="#membership">Members</a><a href="#numbers">Calculator</a>
        <a href="#pilot">Pilot</a><a href="#questions">Questions</a>
      </nav>

      <section id="council">
        <span className="bl-tag">01 · The Women’s Council</span>
        <h2>Who owns <em>Frequency Labs?</em></h2>
        <p className="seat-lead">The Council would be the company’s five-person board. Three women who run the business would each own 20% directly. One serves as chief executive and another chairs the board.</p>
        <div className="seat-shares">
          <div><strong>60%</strong>Women founders</div><div><strong>20%</strong>Daniel</div><div><strong>20%</strong>Cooperative</div>
        </div>
        <div className="seat-people">
          {seats.map(([name, text], i) => <div key={name}><small>Seat 0{i + 1}</small><h3>{name}</h3><p>{text}</p></div>)}
        </div>
        <p className="seat-note">A proposed destination. No shares change hands here. The five equal stakes assume the same ordinary voting and economic rights. Existing agreements stand until the parties agree to changes in writing.</p>
        <h3 className="seat-sub">Who has the last word?</h3>
        {decisions.map(([what, who, how]) => (
          <div className="seat-decision" key={what}><span>{what}</span><strong>{who}</strong><p>{how}</p></div>
        ))}
        <div className="seat-aside">
          <h3>Protect the majority through the next handoff.</h3>
          <p>Check both votes and ownership before every financing, option grant or departure. Replacing a director alone leaves her shares untouched. Buying back a departing founder’s entire 20% would leave the other two women at exactly 50%.</p>
          <p>Agree in advance on succession, independent valuation, a funded purchase option and a fair window to find a successor. Pause a deal that would cost women their majority. Have counsel review appointment and transfer rules before anyone signs.</p>
        </div>
      </section>

      <section id="membership">
        <span className="bl-tag">02 · The member cooperative</span>
        <h2>One person. <em>One vote.</em></h2>
        <p className="seat-lead">The cooperative would run local programs, buy places from hosts and own a fifth of Labs. An active neighbor or host could join through participation, including a free gathering. Spending more would never buy another vote.</p>
        <div className="seat-split">
          <div className="seat-photo"><Image src="/brand/frequency/photos/boc-circle-sunset.jpg" alt="Neighbors seated in a Circle outdoors near sunset" fill sizes="(max-width: 760px) 100vw, 540px" /></div>
          <div>
            <h3>“We saved you a place next Thursday, too.”</h3>
            <p>Imagine arriving alone. Someone greets you by name. When you leave, you already know when you’ll see that group again. Both visits are covered and the host gets paid for both.</p>
            <p>In the example below, the cooperative has $1,000 after costs. Divided among 1,000 people, that’s $1 each. Kept together, it gives 20 people two visits each at $25 a visit.</p>
          </div>
        </div>
        <div className="seat-columns">
          <div><h3>What members decide</h3><p>Elect two neighbors, two hosts and one at-large representative to the cooperative board. Give them staggered two-year terms. Members choose their Labs director, approve protected changes and vote on the local budget.</p></div>
          <div><h3>What members share</h3><p>The cooperative receives its share of declared dividends and any net sale proceeds. Members hold that value together. A separate local program could return part of its own surplus to eligible participants based on their purchases.</p></div>
        </div>
      </section>

      <section id="numbers">
        <span className="bl-tag">03 · Interactive model</span>
        <h2>Follow <em>the money.</em></h2>
        <p className="seat-lead">Try a three-month season. Pay hosts and staff first, protect the reserve, then see what could reach the community. Change any example on this device. Nothing here issues shares or moves money.</p>
        <OwnershipCalculator />
      </section>

      <section id="pilot">
        <span className="bl-tag">04 · Encinitas</span>
        <h2>Two visits. <em>Ninety days.</em></h2>
        <p className="seat-lead">Start with five local Spaces and a sponsor. We can find out whether a second invitation builds a relationship before asking anyone to invest.</p>
        <ol className="seat-plan">
          {pilot.map(([days, action, text]) => <li key={days}><small>Days {days}</small><h3>{action}</h3><p>{text}</p></li>)}
        </ol>
        <div className="seat-aside">
          <h3>What would earn a second season?</h3>
          <p>At least 12 of 20 people use both visits, six come a third time within 42 days and four of five hosts want to do it again. Everyone gets paid on time. At 12 returns, places cost $83.33 per returning neighbor before overhead.</p>
          <p>These are targets. If we miss them, ask people what got in the way, change one thing and test again.</p>
        </div>
      </section>

      <section id="questions">
        <span className="bl-tag">05 · Before we sign</span>
        <h2>Questions for <em>the table.</em></h2>
        <details open><summary>How do we get from the current plan to five seats?</summary>
          <p>Compare this with the <Link href="/build/governance">Governance brief</Link>. Verify the company, every prior commitment, the share register and who owns the code, domains and brand. Negotiate roles, pay and authority with the people doing the work.</p>
          <p>One route to explore uses 100 equal shares. Three operating founders hold 20 each and Daniel holds 40. Once the cooperative is trading, Daniel could transfer 20 of his shares to it on agreed terms. A transfer from Daniel would raise no new cash for Labs. Check valuation, tax, securities rules, consents and governing documents first.</p>
        </details>
        <details><summary>Can a member build personal wealth?</summary>
          <p>Hosts earn real income. Eligible customers could receive a refund tied to local trade if the rules are set in advance and the program produces a surplus. A member has no personal right to sell the cooperative’s Labs shares or cash out a fifth of the company.</p>
          <p>A future investment would need its own terms, risk disclosures and lawful offering process. It could be hard to sell and an investor could lose everything. Membership stays open without an investment.</p>
        </details>
        <details><summary>Would a coin or blockchain help?</summary>
          <p>Start with an ordinary share register, separate accounts and a statement members can check. A coin’s market price can move independently of the company’s earnings. Selling a coin with a promise of returns also raises securities questions.</p>
          <p>If independent chapters later need to verify the same published report, test a shared timestamp for that report. Keep attendance, ballots, identities and care records off public ledgers.</p>
        </details>
        <details><summary>What happens when prices rise?</summary>
          <p>Reserve actual dates at an agreed price for one season. Next season, $1,000 buys 16 complete pairs at $30 per visit, down from 20 at $25. Publish that change. Members can seek a sponsor, adjust the number of places or vote to spend more.</p>
        </details>
        <details><summary>Who owns the buildings and charitable funds?</summary>
          <p>This proposal covers the operating platform. Each physical Lab needs its own lease or ownership agreement. A charity or fiscal sponsor controls its own public-benefit funds. Keep charitable money separate from company dividends and document any shared costs.</p>
        </details>
        <details><summary>Where can we check the thinking?</summary>
          <p>Explore how <a href="https://www.upandgo.coop/pages/about">Up &amp; Go</a> puts workers in charge of a platform, the <a href="https://www.sewa.org/wp-content/uploads/2021/07/wcms_633752.pdf">SEWA federation study</a> on women’s leadership and <a href="https://share.stocksy.com/patronage-2021">Stocksy’s patronage example</a>.</p>
          <p>Discuss <a href="https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CORP&amp;sectionNum=12201.">California cooperative law</a>, <a href="https://uscode.house.gov/us/usc/119-134/t26/s1388/">federal patronage rules</a> and the SEC’s guidance on <a href="https://www.sec.gov/resources-small-businesses/capital-raising-building-blocks/transactions-involving-crypto-assets">crypto assets</a> and <a href="https://www.sec.gov/resources-small-businesses/exempt-offerings/regulation-crowdfunding">crowdfunding</a> with qualified advisers.</p>
        </details>
        <p className="seat-note">For discussion only. The examples are hypothetical. This proposal makes no offer of securities, guarantee of repayment or promise of ownership.</p>
        <div className="bl-acts"><Link className="bl-btn bl-ghost" href="/build">← Back to the library</Link><a className="bl-btn bl-ghost" href="#ownership">Back to top ↑</a></div>
      </section>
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
