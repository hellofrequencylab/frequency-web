// A replay keeps its log identity. A later admission of the same seat is a new delivery.
// Use a decimal string for bigint identities outside JavaScript's safe integer range.
export interface AdmissionLogRow {
  id: number | string | bigint
  event_id: string
  seat_kind: 'rsvp' | 'ticket'
  seat_id: string
  type: 'admitted' | 'admission_reversed'
  at: string
}

export function admissionDelivery(row: AdmissionLogRow) {
  const id = String(row.id)
  if ((typeof row.id === 'number' && !Number.isSafeInteger(row.id)) ||
      !/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > BigInt('9223372036854775807')) {
    throw new RangeError('Invalid admission log identity')
  }
  return {
    key: 'admission:' + id,
    type: row.type,
    eventId: row.event_id,
    seat: { kind: row.seat_kind, id: row.seat_id },
    at: row.at,
  }
}
