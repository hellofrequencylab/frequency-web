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
