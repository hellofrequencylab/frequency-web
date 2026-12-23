import { it, expect } from 'vitest'
import { verifiedClosure } from './membership-billing-review'

const row = { space_id:'studio', member_profile_id:'me', linked_subscription:'a', other_subscription:'b', dedupe_key:'k', created_at:'' }
it.each([
  ['active','me',false], ['past_due','me',false], ['canceled','other',false], ['canceled','me',true],
] as const)('checks the second subscription %s for %s',async (status, member, expected)=>{
  expect(await verifiedClosure(row, async id => ({id,status:id==='a'?'active':status,
    metadata:{kind:'space_membership',space_id:'studio',member_id:id==='a'?'me':member}}))).toBe(expected)
})
