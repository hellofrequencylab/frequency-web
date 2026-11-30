import { notFound } from 'next/navigation'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { getCallerProfile } from '@/lib/auth'
import { EmptyState } from '@/components/ui/empty-state'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { getSpaceBySlug } from '@/lib/spaces/store'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { crossListingManagement, collectiveListingSpace, belongsToLiveCollective } from '@/lib/collective/cross-listing-store'
import { incomingPartnerInvites, type IncomingPartnerInvite } from '@/lib/collective/partners-store'
import { CrossListingEditor } from './editor'
import { PartnerInvites } from './partner-invites'
import { consoleBack } from '@/lib/spaces/console-back'
export const metadata={title:'Collective listings'}
export default async function CrossListingPage({params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params
  const caller=await getCallerProfile()
  const space=await getSpaceBySlug(slug)
  if(!caller || !space) notFound()
  if(space.ownerProfileId!==caller.id || !spaceFunctionAccess(space,'profile','admin')) {
    // LIVE-2609: the console shows this row to the whole team, so a teammate or a staff previewer who opens it
    // is told it is the owner's, not handed a not-found. Anyone who cannot manage the Space still gets the 404.
    const {canManage,staffViewing}=await resolveSpaceManageAccess(space,caller.id,caller.webRole)
    if(!canManage && !staffViewing) notFound()
    return <ConsoleFocusTemplate back={consoleBack(slug, 'marketing')} title="Collective listings"><EmptyState variant="permission" title="Only the owner manages listings" description="Listing a Journey or Circle with another Space, and answering a Collective partner invite, is up to the owner of this Space. Ask them if you need one."/></ConsoleFocusTemplate>
  }
  const source=await collectiveListingSpace(space.id)
  const canRequest=!!source && source.visibility!=='private' && await belongsToLiveCollective(source)
  // Partner invites (SCAN-982) land here: this is where a partner lists with the Collective it joins.
  const [management,invites]=await Promise.all([crossListingManagement(space.id),incomingPartnerInvites(space.id).catch((error:unknown):IncomingPartnerInvite[]=>{console.error('[collective-partners] invite read failed',error);return []})])
  return <ConsoleFocusTemplate back={consoleBack(slug, 'marketing')} title="Collective listings" description="List a Journey or Circle with another Space. Its owner approves before it appears."><div className="space-y-10"><PartnerInvites invites={invites}/><CrossListingEditor spaceId={space.id} canRequest={canRequest} {...management}/></div></ConsoleFocusTemplate>
}
