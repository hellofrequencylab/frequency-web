import { expect, it } from 'vitest'
import { summarizeLeadActivity } from './lead-activity'

it('summarizes contact tasks without exposing names or contact data outside the result set',()=>{
  const tasks = [
    {contact_id:'busy', status:'open', assignee_profile_id:null},
    {contact_id:'busy', status:'doing', assignee_profile_id:'member'},
    {contact_id:'busy', status:'done', assignee_profile_id:'member'},
    {contact_id:'done', status:'done', assignee_profile_id:null},
    {contact_id:'started', status:'doing', assignee_profile_id:'member'},
    {contact_id:'other', status:'open', assignee_profile_id:'colleague'},
    {contact_id:null, status:'open', assignee_profile_id:null},
  ]
  const expected = {busy:'Needs an owner',done:'Complete',started:'Assigned',empty:'No tasks'}
  expect(summarizeLeadActivity(Object.keys(expected),tasks)).toEqual(expected)
  expect(summarizeLeadActivity(Object.keys(expected),tasks.reverse())).toEqual(expected)
})
