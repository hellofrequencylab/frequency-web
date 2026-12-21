import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { buildGate } from '../../_library/gate'
import { chapterMetadata } from '../chapters'
import { ChapterHeader, chapterIntro, renderChapter } from '../chapter-frame'
import { BoardVote } from './board-vote'
import './governance.css'

export const dynamic = 'force-dynamic'
export const metadata = { ...chapterMetadata('ownership-governance'), robots: LINK_ONLY_ROBOTS }

export default async function SharedLeadershipPage() {
  const locked = await buildGate('ownership-governance')
  if (locked) return locked
  return renderChapter('ownership-governance', <>
    <ChapterHeader title={<>Five seats. <em className="bl-iri-text">Shared authority.</em></>}>
      {await chapterIntro('ownership-governance', 'The founder guides product and brand. The COO leads operations.')} The Women’s Council appoints two independent directors. Cooperative members elect the fifth. Each director has one vote, whatever they own.
    </ChapterHeader>
    <BoardVote />
    <div className="seat-rules">
      <section>
        <h2>Everyday decisions</h2>
        <p>The COO and founder can act within the approved budget. Three directors can set priorities and approve the next budget. Independent reviewers handle conflicts of interest.</p>
      </section>
      <section>
        <h2>Protected decisions</h2>
        <p>A sale, major debt, dilution, an exclusive license or moving the brand or software requires four board votes and separate approval by both the Women’s Council and cooperative members. Changing these protections takes the same approvals.</p>
      </section>
      <section>
        <h2>When a leader leaves</h2>
        <p>Keep a majority of women on the board. Each group selects its own successors. Nobody holds two seats, inherits office or appoints a majority. Vacancies keep the same voting thresholds. Disputed removals get independent review.</p>
      </section>
      <section>
        <h2>What members own together</h2>
        <p>Frequency’s for-profit company would own the platform, subscriptions and stakes in local Labs. The co-op would receive 20% of owner distributions and net sale proceeds. An independent Foundation directs charitable gifts and grants to free Circles and scholarships.</p>
      </section>
    </div>
    <details className="seat-launch">
      <summary>What needs to happen before the first buy-in?</summary>
      <p>Confirm the assets, prior commitments and transfer terms. Have California counsel and a tax adviser review the company, cooperative and membership program. Put voting rights, succession and financial reporting in writing before accepting money.</p>
      <p>Freeze extraordinary deals while the board, Council and cooperative are forming. At closing, transfer 20% to the cooperative. Require two approvals for extraordinary payments and changes to account access. If leaders disagree, keep essential services running under the last approved budget and begin mediation.</p>
    </details>
  </>)
}
