// The membership row is authoritative. Free memberships can have a pending
// payment status and existing members keep access while a renewal retries.
export function grantsSpaceBenefit(status: string | null | undefined): boolean {
  return status === 'active'
}
