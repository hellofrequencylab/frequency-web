import { clock, type Hours } from './room-model'

export type Practitioner = { key: string; name: string; role: string; bio?: string; photo: string }
export type PracticeEditor = Practitioner & {
  rules?: RoomRules; hours: Hours; mine: boolean; linked: boolean; sync: boolean; handle: string | null
}
export type Editors = { manager: boolean; practices: PracticeEditor[]; rooms?: string[] }
export type PracticeTimes = { starts: number[]; rooms: Record<number, string[]> }
export const lengths = [15, 30, 40, 45, 60, 75, 90, 120, 180]
export const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export function businessHours(): Hours {
  return weekdays.map((_, day) => day === 0 ? null : [540, 1080])
}

export function validWeek(week: unknown): week is Hours {
  return Array.isArray(week) && week.length === 7 && week.every((pair, i) =>
    pair === null || (i !== 0 && Array.isArray(pair) && pair.length === 2 &&
      pair.every(Number.isInteger) && pair[0] >= 540 && pair[1] <= 1080 && pair[1] > pair[0]))
}
export function publishedWeek(value: unknown): Hours {
  if (value === undefined || value === null) return businessHours()
  return validWeek(value) ? value : weekdays.map(() => null)
}

export function practitioners(items: unknown): Practitioner[] {
  if (!Array.isArray(items)) return []
  const roster: Practitioner[] = []
  for (const item of items) {
    if (!item || typeof item.name !== 'string') continue
    const name = item.name.trim()
    if (!name || name.length > 110) continue
    const key = encodeURIComponent(name.normalize('NFC').toLowerCase())
    const photo = typeof item.photo === 'string' && /^(?:https:\/\/|\/(?!\/))/.test(item.photo) ? item.photo : ''
    roster.push({ key, name, role: typeof item.role === 'string' ? item.role : '', bio: typeof item.bio === 'string' ? item.bio.slice(0,700) : '', photo })
  }
  // Duplicate names are ambiguous. Never let two listings edit the same diary.
  return roster.filter(x => roster.filter(y => x.key === y.key).length === 1)
}

export function windowLabel(hours: Hours, day: number) {
  const bounds = hours[day]
  return bounds ? clock(bounds[0]) + ' – ' + clock(bounds[1]) : 'Closed'
}

export type BusyPeriod = { startMs: number; endMs: number }
export function startsForPractice(hours: Hours, day: number, minutes: number, midnight: number, now: number,
  blocked: BusyPeriod[], rooms: { name: string; times: number[]; before?:number; after?:number }[]): PracticeTimes {
  const result: PracticeTimes = { starts: [], rooms: {} }
  const bounds = publishedWeek(hours)[day]
  if (!bounds || !lengths.includes(minutes) || !Number.isFinite(midnight)) return result
  for (let t = Math.ceil(bounds[0] / 30) * 30; t + minutes <= bounds[1]; t += 30) {
    const start = midnight + t * 60000
    const end = start + minutes * 60000
    if (start <= now || blocked.some(b => start < b.endMs && b.startMs < end)) continue
    // Rental inventories have hourly lengths, starting every half hour.
    // For a 90-minute visit both overlapping hours must fit in the same room.
    const last = Math.min(1020, t + Math.max(0, Math.ceil((minutes - 60) / 30)) * 30)
    const open = rooms.filter(room => {
      const setup=room.before??0,cleanup=room.after??0
      if(t-setup<bounds[0]||t+minutes+cleanup>bounds[1]||
        blocked.some(b=>start-setup*60000<b.endMs&&end+cleanup*60000>b.startMs))return false
      for (let m = Math.min(t, 1020); m <= last; m += 30) if (!room.times.includes(m)) return false
      return true
    })
    if (!open.length) continue
    result.starts.push(t)
    result.rooms[t] = open.map(r => r.name)
  }
  return result
}

export const practices = [
  {name:'Private session', durations:[30,45,60,75,90,120]},
  {name:'Reiki', durations:[40,60]},
  {name:'Intuitive massage', durations:[60,75,90]},
  {name:'Movement & sound', durations:[60,90,120]},
]
export type RoomRules = string[][]
export type Choice = { key: string; room: string; alternate: boolean }
export type PracticeDay = { keys:string[]; starts:Record<number, Choice[]>; cents:number|null }

export function roomRules(person:Practitioner, stored:unknown):RoomRules {
  if(stored!=null){
    if(Array.isArray(stored)&&stored.length===practices.length&&stored.every(pair=>
      Array.isArray(pair)&&pair.length<=2&&pair.every(r=>typeof r==='string'&&r.length<=65)))return stored
    return practices.map(()=>[])
  }
  // Unlinked listings can receive inquiries. Never infer an account from a name or role.
  const role=person.role.toLowerCase()
  const bodywork=role.includes('massage')
  const movement=/yoga|embodiment|movement/.test(role)
  const energy=role.includes('reiki')
  const main='Main room',office='Counseling office',table='Massage room 1',multi='Multi-use room'
  return [
    bodywork?[table]:movement?(energy?[multi,main]:[main,multi]):energy?[multi,table]:[office,multi],
    energy?(movement?[multi]:[office,table]):[],
    bodywork?[table]:[],
    movement?[main,multi]:[],
  ]
}

export function practicePrice(rows:{name:string; durationMinutes:number; priceCents:number|null; active:boolean; priceMode?:string}[],kind:number,minutes:number){
  const name=(kind===1?({40:'Reiki Healing',60:'Reiki Healing 60 minutes'} as Record<number,string>):
    kind===2?({60:'Intuitive Massage',75:'Intuitive Massage 75 minutes',90:'Intuitive Massage 90 minutes with Sound Healing'} as Record<number,string>):{})[minutes]
  if(!name)return null
  const matched=rows.filter(r=>r.active&&r.name===name&&r.durationMinutes===minutes&&r.priceMode!=='from')
  const cents=matched.length===1?matched[0].priceCents:null
  return cents&&Number.isSafeInteger(cents)&&cents>0?cents:null
}

export function choicesAt(day:PracticeDay|undefined,minute:number|null,person:string){
  if(!day||minute===null)return []
  return (day.starts[minute]??[]).filter(p=>!person||p.key===person)
}
