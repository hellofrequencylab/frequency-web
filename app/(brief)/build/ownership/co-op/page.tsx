import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { buildGate } from '../../_library/gate'
import { chapterMetadata } from '../chapters'
import { ChapterHeader, renderChapter } from '../chapter-frame'
import { MemberProgram } from './member-program'

export const dynamic = 'force-dynamic'
export const metadata = { ...chapterMetadata('ownership-coop'), robots: LINK_ONLY_ROBOTS }

export default async function CooperativePage() {
  const locked = await buildGate('ownership-coop')
  if (locked) return locked
  return renderChapter('ownership-coop', <>
    <ChapterHeader title={<>One membership. <em className="bl-iri-text">One vote.</em></>}>
      A one-time $25 contribution would make you a member of the cooperative. Anyone eligible could join, with no cap on membership. Website subscriptions and Lab visits stay separate.
    </ChapterHeader>
    <MemberProgram />
  </>)
}
