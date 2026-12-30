import 'server-only'
import { createHash } from 'node:crypto'

// Use the existing deal primary key for concurrent retries. A visitor's submission
// id alone can never select a deal. Include the server-resolved tenant and holder.
export function inquiryDealId(spaceId: string, contactId: string | null, key: string) {
  const bytes = createHash('sha256').update(JSON.stringify([
    'relay-deal-v1', spaceId, contactId, key.toLowerCase(),
  ])).digest()
  bytes[6] = (bytes[6] & 0x0f) | 0x80
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.toString('hex', 0, 16)
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-')
}
