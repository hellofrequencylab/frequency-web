/** The most each number on a housing listing may be. Past the database's own limit the home's details were
 *  refused and the listing was left half saved, with nothing said about which box (LIVE-4832). */
export const HOUSING_LIMITS = {
  sqft: { label: 'Square feet', max: 1_000_000 },
  rent: { label: 'Rent', max: 1_000_000 },
  deposit: { label: 'Deposit', max: 1_000_000 },
  lease_months: { label: 'Lease months', max: 600 },
  bedrooms: { label: 'Bedrooms', max: 100 },
  bathrooms: { label: 'Bathrooms', max: 100 },
  household_size: { label: 'People in the home', max: 100 },
  move_in_costs: { label: 'Move-in costs', max: 1_000_000 },
  min_stay_months: { label: 'Minimum stay', max: 600 },
  max_occupants: { label: 'Max occupants', max: 1_000 },
} as const

/** The first number that is too big, as a sentence, or null. PURE. */
export function housingNumberError(form: Pick<FormData, 'get'>): string | null {
  for (const [name, { label, max }] of Object.entries(HOUSING_LIMITS)) {
    if (Number(form.get(name)) > max) return `${label} can be up to ${max.toLocaleString('en-US')}.`
  }
  return null
}
