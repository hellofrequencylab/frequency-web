// Shared event links may carry another member's distance filter. The viewer's own
// saved home is the origin for both the list and the map. Never claim a radius
// we did not measure or one beyond the nearby read's 50 km reach.
export const NEAR_OPTIONS = [
  { value: '10', label: 'Within 10 km' },
  { value: '25', label: 'Within 25 km' },
  { value: '50', label: 'Within 50 km' },
]

export function eventLocationFilter(request: { near?: string; sort?: string }, hasHome: boolean) {
  const radius = NEAR_OPTIONS.find((option) => option.value === request.near)?.value
  const nearest = request.sort === 'distance'
  return {
    near: hasHome ? radius : undefined,
    sort: !hasHome && nearest ? undefined : request.sort,
    needsHome: !hasHome && (!!radius || nearest),
  }
}
