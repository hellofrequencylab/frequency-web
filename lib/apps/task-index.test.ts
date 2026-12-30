import { expect, it } from 'vitest'
import { rankedApps } from '@/components/frequency/site/pages/app-studio/ranked-apps'
import { appIds, myApps, searchApps } from './products'
import { taskOrder } from './task-index'

const cases = [
  ['mind map maker', 'maps'],
  ['QR code generator', 'qr'],
  ['link in bio', 'spot'],
  ['host an event', 'events'],
  ['birth chart', 'chart'],
  ['appointment scheduling', 'book'],
  ['shared calendar', 'time'],
  ['start a group', 'circles'],
  ['digital membership card', 'cards'],
  ['event check in', 'door'],
  ['membership tiers', 'members'],
  ['online store', 'shop'],
  ['donation page', 'give'],
  ['website builder', 'web'],
  ['course builder', 'learn'],
  ['invite staff', 'staff'],
  ['shared inbox', 'messages'],
  ['email marketing', 'drive'],
  ['QR analytics', 'insight'],
  ['group program', 'program'],
  ['podcast', 'audio'],
  ['partner calendar', 'partner'],
  ['multiple locations', 'network'],
  ['scavenger hunt', 'hunt'],
  ['FAQ chatbot', 'guide'],
  ['NFC writer', 'device'],
  ['local marketplace', 'market'],
]
it('covers every app once',()=>expect([...taskOrder].sort()).toEqual([...appIds].sort()))
it.each(cases)('ranks %s first', (query,id)=>expect(rankedApps(query)[0]).toBe(id))
it('handles ambiguity without mixing introductions into charts',()=>{
  expect(rankedApps('scheduling').slice(0,2)).toEqual(['book','time'])
  for(const key of ['check in','check-in','CHECKIN']) expect(rankedApps(key)[0]).toBe('door')
  for(const key of ['synastry','astrology matching']) expect(rankedApps(key)).toEqual(['chart'])
  expect(rankedApps('Sales Flow')[0]).toBe('messages')
  expect(rankedApps('How do I make a mind-map?')[0]).toBe('maps')
  expect(rankedApps('QR codes')[0]).toBe('qr')
  expect(rankedApps('take appointments')[0]).toBe('book')
})
it('filters before ranking even for a pinned app',()=>{
  const items=myApps({charts:false,team:false,trails:false})
  expect(searchApps(items,'birth chart','All',['chart'])).toEqual([])
  expect(searchApps(items,'mind map maker','All',[])[0].id).toBe('maps')
})
it('keeps scheduling ties consistent across catalogs while preserving each default order and filter', () => {
  const ids: Parameters<typeof rankedApps>[1] = ['time', 'book']
  expect(rankedApps('scheduling', ids)).toEqual(['book', 'time'])
  expect(rankedApps('scheduling', ids)).toEqual(rankedApps('scheduling').filter(id => ids.includes(id)))
  expect(rankedApps('scheduling', ['time'])).toEqual(['time'])
  expect(rankedApps(' ', ids)).toEqual(['time', 'book'])
})
it('uses the same tie order in the launcher after permission filtering and explicit pins', () => {
  const entries: Parameters<typeof searchApps>[0] = [
    { id: 'time', name: 'Calendar', section: 'Included', summary: '', href: '/calendar' },
    { id: 'book', name: 'Bookings', section: 'Included', summary: '', href: '/book' },
  ]
  const ids = (term: string, pins: string[] = []) => searchApps(entries, term, 'All', pins).map(row => row.id)
  expect(ids('scheduling')).toEqual(['book', 'time'])
  expect(ids('scheduling', ['time'])).toEqual(['time', 'book'])
  expect(ids('')).toEqual(['time', 'book'])
  expect(searchApps(entries.slice(0, 1), 'scheduling', 'All', [])).toEqual(entries.slice(0, 1))
})
