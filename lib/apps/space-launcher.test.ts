import { describe, expect, it, vi } from 'vitest'
import { spaceDestinations, singleSpaceLinks } from './space-launcher'
import type { Destination } from './products'
import { listManagedSpaces } from '@/lib/spaces/managed'
import { getCallerProfile } from '@/lib/auth'

vi.mock('@/lib/spaces/managed', () => ({listManagedSpaces:vi.fn()}))
vi.mock('@/lib/auth', () => ({getCallerProfile:vi.fn()}))

const inbox={label:'Inbox',href:'/spaces/studio/conversations'}
const flow={label:'Sales Flow',href:'/spaces/studio/crm?view=pipeline'}
const relay:Destination={id:'messages',name:'Frequency Relay',section:'Business',summary:'',href:inbox.href}

describe('App library and Space workspace links',()=>{
  it('keeps Relay workspace access independent in both directions',()=>{
    expect(spaceDestinations([{...relay,links:[inbox]}])).toEqual({messages:inbox.href})
    expect(spaceDestinations([{...relay,href:flow.href,links:[flow]}])).toEqual({sales:flow.href})
    expect(spaceDestinations([{...relay,links:[inbox,flow]}])).toEqual({messages:inbox.href,sales:flow.href})
  })
  it('only exposes app destinations and preserves their scoped hrefs',()=>{
    const calendar:Destination={id:'time',name:'Calendar',summary:'',section:'Business',href:'/spaces/studio/settings/calendar'}
    expect(spaceDestinations([calendar,{...calendar,section:'Included',id:'billing',href:'/spaces/studio/billing'}])).toEqual({time:calendar.href})
  })
  it('does not pick a Space when the viewer manages multiple businesses',async()=>{
    vi.mocked(getCallerProfile).mockResolvedValueOnce({id:'sample'} as NonNullable<Awaited<ReturnType<typeof getCallerProfile>>>)
    vi.mocked(listManagedSpaces).mockResolvedValueOnce(['first','second'].map(slug=>({
      id:slug,name:slug,slug,type:'business',isOwner:true,settingsHref:'/spaces/'+slug+'/manage'
    })))
    expect(await singleSpaceLinks()).toBeUndefined()
  })
})
