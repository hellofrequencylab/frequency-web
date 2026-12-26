// The new pricing in sentences, for local preview surfaces only (planPreview in ./local-pricing.ts). Every
// figure is read from the plan catalog, NETWORK_PLAN or the calculator, so one change reaches every line.
import { ANNUAL_MONTHS_FREE } from '@/lib/billing/pricing-keys'
import { NETWORK_PLAN } from '@/lib/pricing/plans'
import { businessPrice, businessTop, collectivePrice, partnerSpaces } from './plan-preview'

const cash = (n: number) => '$' + n.toLocaleString('en-US')
const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const count = (n: number) => words[n] ?? String(n)
const networkPrice = cash(NETWORK_PLAN.monthlyCents / 100)

export const previewMessage = `Join free. Business is ${cash(businessPrice)} to ${cash(businessTop)} a month, by how much you use. Collective is ${cash(collectivePrice)} a month, for partnering with up to ${partnerSpaces} other Spaces.`
export const previewAnnual = `Pay yearly and get 12 months for the price of ${12 - ANNUAL_MONTHS_FREE}.`
export const previewOffer = previewMessage + ' ' + previewAnnual
export const previewNetwork = `Network is for one organization with locations, from ${networkPrice} a month with ${count(NETWORK_PLAN.includedChapters)} locations.`
/** Checkout refuses a single app today, so every place that shows its price says so. */
export const notOnSale = 'Not on sale yet'
