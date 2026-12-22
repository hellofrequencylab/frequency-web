import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { buildGate } from '../../_library/gate'
import { chapterMetadata } from '../chapters'
import { ChapterHeader, chapterIntro, renderChapter } from '../chapter-frame'
import { DEFAULTS } from '../ownership-model'
import { BoardVote } from './board-vote'
import './governance.css'

export const dynamic = 'force-dynamic'
export const metadata = { ...chapterMetadata('ownership-governance'), robots: LINK_ONLY_ROBOTS }

export default async function SharedLeadershipPage() {
  const locked = await buildGate('ownership-governance')
  if (locked) return locked
  return renderChapter('ownership-governance', <>
    <ChapterHeader title={<>Five directors. <em className="bl-iri-text">Shared authority.</em></>}>
      {await chapterIntro('ownership-governance', 'The Janitor, who started Frequency, guides product and brand. The COO leads operations.')} The Council appoints two directors. Seatholders elect the fifth. Each director has one vote, whatever they own.
    </ChapterHeader>
    <BoardVote />
    <div className="seat-rules">
      <section>
        <h2>The Council</h2>
        <p>The Women’s Council starts with three to five women. They are the Keepers. The Council recognizes and seats new Keepers itself, and a Keeper may also be an owner.</p>
        <p>Women lead first, by charter: a charter majority of women, and women are invited first. One guard holds: no one governs what pays them. People the company pays never hold a majority of the Council.</p>
      </section>
      <section>
        <h2>The Keeper Share</h2>
        <p>The Council holds one unit, the Keeper Share, through a purpose trust it directs. The Keeper Share carries control and no money. It pays nothing, and it can never be sold.</p>
        <p>With it the Council appoints and removes the Stewards and its two directors, must consent to any of the Sacred Five, and directs the Care share.</p>
      </section>
      <section>
        <h2>The Sacred Five</h2>
        <p>Five decisions are protected: selling Frequency or bringing in outside investors, taking on significant debt, changing the mission or the Living Charter, removing an owner, and changing these rules.</p>
        <p>Each one needs the Council’s consent. On a sale the people’s ring votes too, alongside the board and the Council.</p>
      </section>
      <section>
        <h2>When a Steward leaves</h2>
        <p>Their units are bought back at fair value. The people’s ring has first right to them, so units come home. A vote is never inherited.</p>
      </section>
      <section>
        <h2>Four bodies</h2>
        <p>Frequency Labs is the company. A California cooperative holds the Commons. A purpose trust holds the Keeper Share. The Foundation sits under a fiscal sponsor and receives Care, directed by the Council.</p>
      </section>
      <section>
        <h2>The path</h2>
        <p>Four phases: Seed, Commons, Well and Handoff. In the Commons phase the cooperative forms, {DEFAULTS.commonsPct}% of the company moves to the Commons and seatholders elect the fifth director for the first time. Handoff comes in year seven.</p>
      </section>
    </div>
    <details className="seat-launch">
      <summary>What has to happen before any money is accepted?</summary>
      <p>California counsel and a tax adviser review everything first: the company, the cooperative, the purpose trust and the Foundation. This is a proposal, and the numbers on these pages are samples.</p>
    </details>
  </>)
}
