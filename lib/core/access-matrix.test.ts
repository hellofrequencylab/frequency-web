import { describe, it, expect } from 'vitest'
import {
  accessTo,
  canUse,
  isGated,
  columnsForHats,
  maxLevel,
  type Hats,
} from '@/lib/core/access-matrix'

// Hat helpers for readable cases.
const visitor: Hats = { loggedIn: false }
const freeMember: Hats = { loggedIn: true, role: 'member', tier: 'free' }
const paidMember: Hats = { loggedIn: true, role: 'member', tier: 'crew' }
const host: Hats = { loggedIn: true, role: 'host', tier: 'free' }
const mentor: Hats = { loggedIn: true, role: 'mentor', tier: 'free' }
const business: Hats = { loggedIn: true, role: 'member', tier: 'free', personas: ['business'] }
const organization: Hats = { loggedIn: true, role: 'member', tier: 'free', personas: ['organization'] }
const collaborator: Hats = { loggedIn: true, role: 'member', tier: 'free', personas: ['collaborator'] }
const practitioner: Hats = { loggedIn: true, role: 'member', tier: 'free', personas: ['practitioner'] }
const analystStaff: Hats = { loggedIn: true, role: 'member', tier: 'free', staff: 'analyst' }
const adminRole: Hats = { loggedIn: true, role: 'admin' }
const janitor: Hats = { loggedIn: true, role: 'janitor' }

describe('maxLevel', () => {
  it('orders none < limited < full', () => {
    expect(maxLevel('none', 'limited')).toBe('limited')
    expect(maxLevel('limited', 'full')).toBe('full')
    expect(maxLevel('full', 'none')).toBe('full')
  })
})

describe('one site for everyone — Community + Quest', () => {
  it('visitors preview, members get full', () => {
    expect(accessTo('feed', visitor)).toBe('limited')
    expect(accessTo('feed', freeMember)).toBe('full')
    expect(accessTo('circles', visitor)).toBe('limited')
    expect(accessTo('practices', freeMember)).toBe('full')
  })

  it('Message Boards are members-only (no visitor preview)', () => {
    expect(accessTo('messageBoards', visitor)).toBe('none')
    expect(accessTo('messageBoards', freeMember)).toBe('full')
  })
})

describe('the ✋ paid-membership gate (the Entitlement axis)', () => {
  it('free members are limited; paying unlocks full', () => {
    // 🔴 'vault' LEFT THIS LIST (ADR-1295, owner ruling 2026-09-09, OWN-071). It was the Quest's one
    // ✋→✅ row, which is what muted the Vault Store grid for a free member; the Quest is a side
    // thing we all do together, so the row joined its four siblings at member: 'full'. See the
    // assertion below.
    for (const s of ['studioOverview', 'personalCrm', 'qrStudio'] as const) {
      expect(accessTo(s, freeMember)).toBe('limited')
      expect(isGated(s, freeMember)).toBe(true)
      expect(accessTo(s, paidMember)).toBe('full')
    }
  })

  it('the Vault is NOT one of them: every Quest surface is open to a free member (ADR-1295)', () => {
    for (const s of ['quest', 'journeys', 'practices', 'library', 'vault'] as const) {
      expect(accessTo(s, freeMember)).toBe('full')
      expect(isGated(s, freeMember)).toBe(false)
    }
  })

  it('stewardship also unlocks the paid surfaces (host is full today)', () => {
    expect(accessTo('qrStudio', host)).toBe('full')
    expect(accessTo('studioOverview', host)).toBe('full')
  })
})

describe('Studio business block — Partners only', () => {
  it('Business/Organization get the business CRM, members do not', () => {
    expect(accessTo('businessCrm', freeMember)).toBe('none')
    expect(accessTo('businessCrm', host)).toBe('none')
    expect(accessTo('businessCrm', business)).toBe('full')
    expect(accessTo('businessCrm', organization)).toBe('full')
    expect(accessTo('businessCrm', practitioner)).toBe('limited')
  })

  // 🔴 `hookNetwork` was asserted here (Organization-only) until ADR-1168 retired the surface: the
  // function is `website` and the NAME belongs to a separate app. The replacement asserts the thing
  // that actually has to stay true -- that removing the row cost the two personas nothing.
  it('the Space website covers what Hook Network used to, for both partner tiers', () => {
    expect(accessTo('website', business)).toBe('full')
    expect(accessTo('website', organization)).toBe('full')
    expect(accessTo('website', host)).toBe('none')
  })

  it('Collaborator gets the Earnings view but not the business CRM', () => {
    expect(accessTo('earnings', collaborator)).toBe('full')
    expect(accessTo('businessCrm', collaborator)).toBe('none')
  })

  it('Website excludes Analyst', () => {
    expect(accessTo('website', business)).toBe('full')
    expect(accessTo('website', analystStaff)).toBe('none')
  })
})

describe('Platform — the Admin/Janitor world & the financials carve-out', () => {
  it('structure management (Hubs/Memberships/Pages) is Admin+ only', () => {
    expect(accessTo('platformManage', host)).toBe('none')
    expect(accessTo('platformManage', mentor)).toBe('none')
    expect(accessTo('platformManage', adminRole)).toBe('full')
    expect(accessTo('platformManage', janitor)).toBe('full')
  })

  it('Financial Dashboard is Admin+ since LIVE-3842 (Admin and Janitor share admin settings)', () => {
    expect(accessTo('financialDashboard', host)).toBe('none')
    expect(accessTo('financialDashboard', adminRole)).toBe('full')
    expect(accessTo('financialDashboard', janitor)).toBe('full')
  })

  it('Status & Settings are universal (even logged-out)', () => {
    expect(accessTo('status', visitor)).toBe('full')
    expect(accessTo('settings', visitor)).toBe('full')
  })

  it('Insight: host gets a limited view, senior stewards get the deeper one (owner sheet)', () => {
    expect(accessTo('insight', freeMember)).toBe('none')
    expect(accessTo('insight', host)).toBe('limited') // basic circle-support view
    expect(accessTo('insight', mentor)).toBe('full') // guide/mentor get deeper analytics
    expect(accessTo('insight', analystStaff)).toBe('full')
  })
})

describe('most-open union across hats', () => {
  it('a free member who is also a Business gets both worlds', () => {
    const both: Hats = { loggedIn: true, role: 'member', tier: 'free', personas: ['business'] }
    expect(accessTo('feed', both)).toBe('full') // member column
    expect(accessTo('businessCrm', both)).toBe('full') // business column
    expect(accessTo('vault', both)).toBe('full') // the Vault is open to every member (ADR-1295)
  })

  it('janitor sees everything at full', () => {
    for (const s of ['feed', 'vault', 'businessCrm', 'website', 'platformManage', 'financialDashboard'] as const) {
      expect(canUse(s, janitor)).toBe(true)
    }
  })
})

describe('columnsForHats', () => {
  it('logged-out ⇒ just visitor', () => {
    expect([...columnsForHats(visitor)]).toEqual(['visitor'])
  })
  it('a paid member holds member + crew (the paid column)', () => {
    const cols = columnsForHats(paidMember)
    expect(cols.has('member')).toBe(true)
    expect(cols.has('crew')).toBe(true)
    expect(cols.has('host')).toBe(false)
  })
  it('a mentor holds the stewardship ladder below it — but NOT the paid column (decoupled)', () => {
    const cols = columnsForHats(mentor) // free tier
    expect(cols.has('member')).toBe(true)
    expect(cols.has('host')).toBe(true)
    expect(cols.has('guide')).toBe(true)
    expect(cols.has('mentor')).toBe(true)
    expect(cols.has('crew')).toBe(false) // 'crew' = paid; this mentor is on the free tier
    expect(cols.has('admin')).toBe(false)
  })

  it('paid is the tier ONLY — a free-tier host is a steward but not "paid"', () => {
    expect(columnsForHats({ loggedIn: true, role: 'host', tier: 'free' }).has('crew')).toBe(false)
    expect(columnsForHats({ loggedIn: true, role: 'member', tier: 'crew' }).has('crew')).toBe(true)
    // …yet the steward still gets FULL on the steward surfaces, via the role not the tier:
    expect(accessTo('qrStudio', { loggedIn: true, role: 'host', tier: 'free' })).toBe('full')
    expect(accessTo('vault', { loggedIn: true, role: 'host', tier: 'free' })).toBe('full') // open to every member now
  })
})
