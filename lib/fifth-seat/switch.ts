import { envFlag } from '@/lib/env/string'

// FIFTH SEAT RESERVATIONS (LIVE-4604). One switch for the reservation page. Off, which is the default, the
// page answers only to staff, to a person a staff member invited and to a person who has a seat on record,
// held or let go; everyone else gets a 404 (lib/fifth-seat/core.ts pageAccess). On, anyone can open it and reserve.
// It opens reservations only. No money is taken on either setting. Gate: docs/RUNBOOKS.md "Fifth Seat reservations".
export function fifthSeatReserveOpen(): boolean {
  return envFlag('FIFTH_SEAT_RESERVE_OPEN')
}
