import { describe, it, expect, vi, beforeEach } from 'vitest'
import { computeBirthSky } from '@/lib/astrology/chart'
import { oneskyReading } from './reading'
import { reportForPerson, reportSystems, validateSession, type ClientBirth } from './client-report'
import { reportSpace } from './report-access'
import { prepareReport } from '@/app/(main)/spaces/[slug]/onesky/actions'

const gates = vi.hoisted(() => ({ enabled: true, self: true, admin: true, slug: 'garden' }))
vi.mock('@/lib/resonance/chart-flag', () => ({chartResonanceMembersOn:()=>gates.enabled}))
vi.mock('@/lib/auth', () => ({getCallerProfile:async()=>gates.self?{id:'a'}:null}))
vi.mock('@/lib/spaces/entitlements', () => ({getSpaceCapabilities:async()=>({canManageMembers:gates.admin})}))
// The joint branch asks the Team seat instead (lib/spaces/team-access.ts, Path A's file, not on this
// branch). The same stand-in role answers it, so this file reads the same before and after the merge.
vi.mock('@/lib/spaces/team-access', () => ({getCurrentTeamAccess:async(id:string)=>gates.self&&gates.admin&&id==='garden-id'
  ?{actor:'a',canManageMembers:true,space:{id,slug:gates.slug,name:'Garden',type:'space'}}:null}))
vi.mock('@/lib/spaces/store', () => ({getVisibleSpaceBySlug:async()=>({id:'garden-id',slug:gates.slug,name:'Garden',type:'space'})}))
vi.mock('@/lib/spaces/types', () => ({isConsoleSpaceType:()=>true}))

const input: ClientBirth = { permission:true, date:'1985-06-15', precision:'exact', time:'10:30', place:{label:'New York',lat:40.7128,lng:-74.006} }
const chart = oneskyReading(input.date,computeBirthSky({instantMs:Date.parse('1985-06-15T14:30:00Z'),lat:40.7128,lng:-74.006}))!
beforeEach(()=>{ Object.assign(gates,{enabled:true,self:true,admin:true,slug:'garden'}) })

describe('OneSky for a Space',()=>{
  it('checks the current scope on both page load and calculation',async()=>{
    expect(await reportSpace('garden')).toEqual({slug:'garden',name:'Garden'})
    expect(await reportSpace('other')).toBeNull()
    expect(await reportSpace('../garden')).toBeNull()
    for(const gate of ['enabled','admin','self'] as const){
      gates[gate]=false
      expect(await reportSpace('garden')).toBeNull()
      expect(await prepareReport('garden',input)).toHaveProperty('error')
      gates[gate]=true
    }
  })
  it('requires permission, a real birth date and a complete timed birth',async()=>{
    expect(await prepareReport('garden',{...input,permission:false})).toHaveProperty('error')
    expect(validateSession({...input,place:null})).toMatch(/city/)
    expect(validateSession({...input,time:'44:12'})).toMatch(/time/)
    expect(validateSession({...input,date:'1985-02-30'})).toMatch(/date/)
    expect(await prepareReport('garden',{...input,date:'2022-03-13',time:'02:30'})).toHaveProperty('error')
  })
  it('supports approximate time, omits unknown-time details and never returns the raw birth record',async()=>{
    const timed=await prepareReport('garden',{...input,precision:'about'})
    if('error' in timed) throw new Error(timed.error)
    expect(timed.reading.approximate).toBe(true)
    expect(timed.reading.hd).toBeTruthy()
    const date=await prepareReport('garden',{...input,precision:'unknown'})
    if('error' in date)throw new Error(date.error)
    expect(date.reading.hd).toBeNull()
    expect(date.reading.houses).toHaveLength(0)
    expect(reportForPerson(date.reading,['Human Design'],'','')).toBeNull()
    expect(JSON.stringify(date)).not.toContain(input.date)
    expect(JSON.stringify(timed)).not.toContain('New York')
  })
  it('keeps personal and client labels consistent in anonymous print and text reports',()=>{
    for (const personal of [false, true]) {
      const report = reportForPerson(chart, ['Numerology'], '  ', 'Remember this', personal)!
      expect(report.heading).toBe(personal ? 'OneSky · Personal reading' : 'OneSky · Client reading')
      expect(report.notesTitle).toBe(personal ? 'My notes' : 'Session notes')
      expect(report.text).toContain(report.heading)
      expect(report.text).toContain(report.notesTitle + '\nRemember this')
    }
  })
  it('uses only requested systems and excludes hidden themes and raw birth inputs',()=>{
    const all=reportForPerson(chart,[...reportSystems],'A','Check in next month')!
    expect(all.sections.map(s=>s.title)).toEqual(reportSystems)
    expect(all.text).toContain('Check in next month')
    expect(all.text).not.toContain(input.date)
    expect(all.text).not.toContain('New York')
    expect(all.text).not.toContain('10:30')
    const num=reportForPerson(chart,['Numerology'],'','')!
    expect(num.text).toContain('Life Path')
    expect(num.themes).toEqual([])
    expect(num.text).not.toMatch(/Astrology|Human Design|Chinese zodiac|House |Channels|New York/)
    expect(reportForPerson(chart,[],'','')).toBeNull()
  })
})
