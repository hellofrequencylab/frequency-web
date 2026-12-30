/** Only the unambiguous fund link takes precedence over the ordinary booking fallback.
 * Explicit service links still belong to the scheduler. */
export function fundRequested(give: string | string[] | undefined, serviceId: string | null) {
  return give === '1' && serviceId === null
}
