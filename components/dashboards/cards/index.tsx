import { ActivityCard } from './activity'
import { CooBudgetCard } from './coo-budget'
import { CooCheckInCard } from './coo-check-in'
import { CooGrantsCard } from './coo-grants'
import { CooHostsCard } from './coo-hosts'
import { CooMoneyCard } from './coo-money'
import { CooScoreboardCard } from './coo-scoreboard'
import { DealsCard } from './deals'
import { EmailHealthCard } from './email-health'
import { HostHealthCard } from './host-health'
import { MessagesCard } from './messages'
import { MyOnboardingDashCard } from './my-onboarding'
import { NewSpacesCard } from './new-spaces'
import { OnboardingStuckDashCard } from './onboarding-stuck'
import { PaymentsTroubleCard } from './payments-trouble'
import { ReportsQueueCard } from './reports-queue'
import { SalesCard } from './sales'
import { SignupsCard } from './signups'
import { SiteWatchCard } from './site-watch'
import { SupportQueueCard } from './support-queue'
import { WeekEventsCard } from './week-events'
import type { CardPanel } from './types'

export type { CardContext, CardPanel } from './types'

// Every card's panel by key (LIVE-3730). The keys match DASHBOARD_CARDS in lib/dashboards/cards.ts; the
// contract test fails when a catalog card has no panel here, or a panel has no catalog entry.
export const CARD_PANELS: Record<string, CardPanel> = {
  'week-events': WeekEventsCard,
  'signups': SignupsCard,
  'activity': ActivityCard,
  'messages': MessagesCard,
  'site-watch': SiteWatchCard,
  'payments-trouble': PaymentsTroubleCard,
  'support-queue': SupportQueueCard,
  'reports-queue': ReportsQueueCard,
  'email-health': EmailHealthCard,
  'coo-scoreboard': CooScoreboardCard,
  'coo-hosts': CooHostsCard,
  'coo-check-in': CooCheckInCard,
  'coo-grants': CooGrantsCard,
  'host-health': HostHealthCard,
  'deals': DealsCard,
  'new-spaces': NewSpacesCard,
  'sales': SalesCard,
  'my-onboarding': MyOnboardingDashCard,
  'onboarding-stuck': OnboardingStuckDashCard,
  'coo-money': CooMoneyCard,
  'coo-budget': CooBudgetCard,
}
