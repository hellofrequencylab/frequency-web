import { describe, expect, it } from 'vitest'
import { myApps, spaceApps, searchApps, productIds } from './products'
import { resolveSpaceMenu } from '@/lib/admin/modules/space-menu'

describe('Apps uses the member and Space access boundaries',()=>{
  const flags={charts:false,team:false,trails:false}
  const plain = myApps(flags)
  it('lists the 34 records separately from the tools this viewer can open',()=>{
    expect(productIds).toHaveLength(34)
    expect(plain.map(t=>t.id)).toEqual(expect.arrayContaining(['chat','academy','maps','market','cards','spot']))
    for(const row of plain) expect(['team','chart','matrix','hunt','housing','messages','sales']).not.toContain(row.id)
  })
  it('lets Team and member charts vary separately and never points to the internal map',()=>{
    expect(myApps({...flags,team:true}).map(t=>t.id)).toContain('team')
    expect(myApps({...flags,team:true}).map(t=>t.id)).not.toContain('chart')
    const gated=myApps({...flags,charts:true})
    expect(gated.filter(t=>['matrix','chart'].includes(t.id))).toHaveLength(2)
    expect(gated.find(t=>t.id==='maps')?.href).toBe('/apps/mindmap-studio')
    expect(searchApps(gated,'  human  design ', 'All',[]).map(t=>t.id)).toContain('chart')
  })
  it('search and browser pins cannot manufacture a hidden entry',()=>{
    expect(searchApps(plain,'','Pinned',['cards','chart','team']).map(t=>t.id)).toEqual(['cards'])
    expect(searchApps(plain,'','All',['learn'])[0].id).toBe('learn')
    expect(searchApps(plain,'NFC','Personal',[]).map(t=>t.id)).toEqual(['cards'])
    expect(plain.some(row=>row.id==='time')).toBe(false)
    expect(plain.find(row=>row.id==='cards')).toMatchObject({section:'Personal',name:'Membership Card',href:'/apps/membership-card'})
    expect(plain.find(row=>row.id==='qr')).toBeUndefined()
  })
  it('restricts shortcuts to the current managed Space and filtered console functions',()=>{
    const gates={chapters:false,partners:false}
    const allowed=resolveSpaceMenu({canUse:()=>true,canManageMenu:true},{hidden:['space.reach']})
    const restricted=resolveSpaceMenu({canUse:()=>false,canManageMenu:false})
    const slim=spaceApps('new-dawn',restricted,gates)
    expect(slim.map(t=>t.id)).not.toContain('sales')
    expect(slim.map(t=>t.id)).not.toContain('messages')
    const list=spaceApps('new-dawn',allowed,gates)
    expect(list.find(t=>t.id==='messages')?.links?.find(item=>item.label==='Sales Flow')?.href).toBe('/spaces/new-dawn/crm?view=pipeline')
    expect(list.every(t=>t.href.startsWith('/spaces/new-dawn/'))).toBe(true)
    expect(list.map(t=>t.id)).not.toContain('network')
    expect(list.map(t=>t.id)).not.toContain('cards')
    expect(list.map(t=>t.id)).not.toContain('chart')
    expect(spaceApps('new-dawn',allowed,{...gates,reports:true}).find(t=>t.id==='chart')).toMatchObject({section:'Business',href:'/spaces/new-dawn/onesky'})
    expect(spaceApps('new-dawn',allowed,{...gates,partners:true}).map(t=>t.id)).toContain('partner')
    expect(spaceApps('..',allowed,gates)).toEqual([])
    expect(spaceApps('right',[{id:'space.crm',deepLink:()=>'/spaces/wrong/crm'}],gates)).toEqual([])
    expect(new Set(list.map(t=>t.id)).size).toBe(list.length)
  })
  it('keeps independent workspace permissions inside one Relay',()=>{
    const modules=resolveSpaceMenu({canUse:()=>true,canManageMenu:true})
    const gates={chapters:false,partners:false}
    for(const [id,allowed,hidden] of [['conversations','Inbox','Sales Flow'],['crm','Sales Flow','Inbox']]){
      const rows=spaceApps('studio',modules.filter(m=>m.id==='space.'+id),gates)
      expect(rows.map(r=>r.id)).toEqual(['messages'])
      expect(rows[0].links?.map(t=>t.label)).toContain(allowed)
      expect(searchApps(rows,allowed,'Apps',[])).toHaveLength(1)
      expect(searchApps(rows,hidden,'All',[])).toHaveLength(0)
    }
  })
  it('keeps operating tools separate and only shows accessible shortcuts',()=>{
    const gate={canUse:()=>true,canManageMenu:true}
    const list=spaceApps('studio',resolveSpaceMenu(gate),{partners:true,chapters:true,owner:true,profile:true,manageMenu:true,cards:true})
    const ids=(query:string,section='Apps')=>searchApps(list,query,section,[]).map(r=>r.id)
    expect(ids('','Built in')).toEqual(['home','money','billing','publishing'])
    expect(ids('')).toEqual(expect.arrayContaining(['staff','time','events','circles','members','messages','network','partner']))
    expect(ids('')).not.toContain('sales')
    expect(ids('Automations')).toEqual(expect.arrayContaining(['messages','drive']))
    expect(ids('Practices')).toEqual(expect.arrayContaining(['learn','program']))
    expect(ids('Reviews')).toEqual(expect.arrayContaining(['spot','insight']))
    expect(ids('Space cards')).toEqual(['door'])
    const calendar=list.find(row=>row.id==='time')
    expect(calendar?.name).toBe('Calendar')
    expect(calendar?.links).toContainEqual(expect.objectContaining({label:'Manage team',href:'/spaces/studio/settings/members'}))
    const onlyCalendar=spaceApps('studio',resolveSpaceMenu(gate).filter(m=>m.id==='space.calendar'),{partners:false,chapters:false})
    expect(onlyCalendar[0].links?.some(t=>t.label==='Manage team')).toBe(false)
    expect(list.flatMap(row=>row.links??[]).every(t=>t.href.startsWith('/spaces/studio/'))).toBe(true)
    const restricted=spaceApps('studio',resolveSpaceMenu(gate,{activated:[],hidden:['space.automation','space.reviews']}),{partners:false,chapters:false})
    expect(searchApps(restricted,'Space cards','All',[])).toEqual([])
    expect(searchApps(restricted,'Automations','All',[])).toEqual([])
    expect(searchApps(restricted,'Reviews','All',[])).toEqual([])
  })
  it('links Bookings and Insights to the tools they report on, only where this person can open them',()=>{
    const menu=resolveSpaceMenu({canUse:()=>true,canManageMenu:true})
    const links=(id:string,hidden:string[]=[])=>spaceApps('studio',menu.filter(m=>!hidden.includes(m.id)),{chapters:false,partners:false})
      .find(row=>row.id===id)?.links?.map(item=>item.href)
    expect(links('book')).toEqual(expect.arrayContaining(['/spaces/studio/settings/offerings?tab=bookings','/spaces/studio/book','/spaces/studio/settings/calendar']))
    expect(links('insight')).toEqual(expect.arrayContaining(['/spaces/studio/settings/reach','/spaces/studio/settings/qr','/spaces/studio/settings/offerings?tab=bookings']))
    expect(links('book',['space.calendar'])).not.toContain('/spaces/studio/settings/calendar')
    expect(links('book',['space.booking'])).toBeUndefined()
    expect(links('insight',['space.booking','space.reach'])).not.toContain('/spaces/studio/settings/qr')
    expect(links('insight',['space.booking','space.reach'])).not.toContain('/spaces/studio/settings/offerings?tab=bookings')
  })
  it('links Locations to the public Network page only while visitors can open it',()=>{
    const menu=resolveSpaceMenu({canUse:()=>true,canManageMenu:true})
    const chapters=(access:{chapters:boolean;networkPage?:boolean},modules=menu)=>
      spaceApps('studio',modules,{partners:false,...access}).find(row=>row.id==='network')
    const open=chapters({chapters:true,networkPage:true})
    expect(open?.href).toBe('/spaces/studio/settings/chapters')
    expect(open?.links?.map(item=>[item.label,item.href])).toEqual([
      ['Locations','/spaces/studio/settings/chapters'],['Public Network page','/spaces/studio/network']])
    expect(chapters({chapters:true})?.links?.map(item=>item.label)).toEqual(['Locations'])
    expect(chapters({chapters:false,networkPage:true})).toBeUndefined()
    expect(chapters({chapters:true,networkPage:true},menu.filter(m=>m.id!=='space.chapters'))).toBeUndefined()
  })
})

it('opens Relay Inbox directly even when a Space also has the email app', () => {
  const modules = resolveSpaceMenu({canUse: () => true, canManageMenu: true})
  for (const slug of ['older','newer']) {
    const gates = { chapters: false, partners: false }
    const findRelay = (ids: string[]) => spaceApps(slug, modules.filter(m => ids.includes(m.id)), gates).find(m => m.id === 'messages')
    const inbox = '/spaces/' + slug + '/crm/conversations?view=inbox'
    expect(findRelay(['space.conversations'])?.href).toBe(inbox)
    expect(findRelay(['space.conversations','space.crm'])?.href).toBe(inbox)
    expect(findRelay(['space.crm'])?.href).toBe('/spaces/' + slug + '/crm?view=pipeline')
    expect(findRelay([])).toBeUndefined()
  }
})
