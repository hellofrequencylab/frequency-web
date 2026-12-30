import Link from 'next/link'
import { FocusTemplate } from '@/components/templates'
import { MyCardsList } from '@/components/member-cards/my-cards-list'
import { listMyCards, memberCardsEnabled } from '@/lib/member-cards/store'
import { HandleForm } from './handle-form'

export async function recoverCard(profileId: string, path: '/codes' | '/apps/membership-card', loaded: boolean) {
  const cards = memberCardsEnabled() ? await listMyCards(profileId) : []
  return (
    <FocusTemplate width="wide" back={{ href: '/apps', label: 'My apps' }}
      title={path === '/codes' ? 'Your codes' : 'Membership Card'} accent>
      <div className="space-y-8">
        {loaded ? <HandleForm profileId={profileId} /> : (
          <p role="alert">We could not load your profile. <Link href={path} className="text-primary underline">Try again</Link></p>
        )}
        {cards.length > 0 && (
          <section aria-label="Physical cards" className="space-y-3">
            <h2 className="font-display text-lead text-text">Physical cards</h2>
            <p className="text-body-sm text-muted">Lost your card? You can switch it off here without a handle.</p>
            <MyCardsList cards={cards} />
          </section>
        )}
      </div>
    </FocusTemplate>
  )
}
