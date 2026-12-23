import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import MembershipCardPage from '@/app/(main)/apps/membership-card/page'
import { requireProfileId } from '@/lib/auth'
import { memberCardsEnabled } from '@/lib/member-cards/store'
import { ensureMemberCodes } from '@/lib/qr/member-codes'

vi.mock('@/lib/auth',()=>({requireProfileId:vi.fn(async()=>'member')}))
vi.mock('@/lib/member-cards/store',()=>({memberCardsEnabled:vi.fn(()=>false)}))
vi.mock('@/lib/supabase/server',()=>({createClient:async()=>({
  from:()=>({select:()=>({eq:(_key:string,id:string)=>({
    maybeSingle:async()=>({data:id==='member'?{handle:'sample',display_name:'Sample',avatar_url:null}:null}),
  })})}),
})}))
vi.mock('@/lib/qr/member-codes',()=>({ensureMemberCodes:vi.fn(async()=>[
  {id:'other',slug:'gift-code',purpose:'gift_zap'},
  {id:'own',slug:'profile-code',purpose:'connect'},
])}))
vi.mock('@/lib/qr/render-styled',()=>({renderStyledQrSvg:()=>'<svg/>'}))
vi.mock('@/lib/qr/style',()=>({parseStyle:()=>({}),withMemberAvatar:()=>({})}))
vi.mock('@/lib/qr/links',()=>({shortLinkUrl:(slug:string)=>'/q/'+slug}))
vi.mock('@/components/templates',()=>({FocusTemplate:({children}:{children:ReactNode})=><main>{children}</main>}))
vi.mock('@/components/settings/profile-qr-card',()=>({ProfileQrCard:({link}:{link:string})=><span>{link}</span>}))
vi.mock('@/components/member-cards/my-card-section',()=>({MyCardSection:({profileId}:{profileId:string})=><p>Card owner {profileId}</p>}))

describe('Personal Membership Card',()=>{
  it('only loads the signed-in profile QR, even when NFC is disabled',async()=>{
    const html=renderToStaticMarkup(await MembershipCardPage())
    expect(requireProfileId).toHaveBeenCalled()
    expect(ensureMemberCodes).toHaveBeenCalledWith('member','sample')
    expect(html).toContain('/q/profile-code')
    expect(html).not.toContain('gift-code')
    expect(html).toContain('currently unavailable')
    expect(html).not.toContain('Card owner')
  })
  it('shows only the current member’s physical editor when enabled',async()=>{
    vi.mocked(memberCardsEnabled).mockReturnValueOnce(true)
    const html=renderToStaticMarkup(await MembershipCardPage())
    expect(html).toContain('Card owner member')
    expect(html).toContain('/q/profile-code')
    expect(html).not.toContain('/spaces/')
  })
})
