// QUICK ADD (Projects redesign build brief, step 2). "Call venue @emily fri" sets the person and
// the day with no AI: a small, fixed reading of the words, shown back before anything saves.
// Pure. The row derives everything from the text, so removing a word undoes what it set.

interface QuickAddPerson {
  id: string
  /** The name people see, such as "Emily Ross". */
  name: string
  /** An optional handle, matched as well as the first name. */
  handle?: string | null
}

type QuickAddPriority = 'low' | 'medium' | 'high' | 'urgent'

interface QuickAddReading {
  /** The to-do's title: the text without the words that set something. */
  title: string
  /** The person an @word named, when exactly one teammate fits. */
  assignee: QuickAddPerson | null
  /** The day a day word named, as YYYY-MM-DD. */
  dueDay: string | null
  priority: QuickAddPriority | null
  /** @words that fit nobody, or more than one person. They stay in the title. */
  unknownPeople: string[]
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
const WEEKDAY_WORDS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
}
const MONTH_WORDS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
}
const PRIORITY_WORDS: Record<string, QuickAddPriority> = { '!low': 'low', '!medium': 'medium', '!med': 'medium', '!high': 'high', '!urgent': 'urgent' }

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function toUtc(day: string): Date | null {
  const m = DAY_RE.exec(day)
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? d : null
}

function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function addDays(day: string, n: number): string {
  const d = toUtc(day) as Date
  d.setUTCDate(d.getUTCDate() + n)
  return fromUtc(d)
}

/** A month and day on or after today: this year, or next year when it has already passed. */
function comingDate(today: string, month: number, dayOfMonth: number): string | null {
  const year = Number(today.slice(0, 4))
  for (const y of [year, year + 1]) {
    const day = `${y}-${String(month).padStart(2, '0')}-${String(dayOfMonth).padStart(2, '0')}`
    if (toUtc(day) && day >= today) return day
  }
  return null
}

function clean(word: string): string {
  return word.toLowerCase().replace(/[.,;:]+$/, '')
}

function findPerson(word: string, people: readonly QuickAddPerson[]): QuickAddPerson | null {
  const want = word.slice(1).toLowerCase()
  if (!want) return null
  const fits = people.filter((p) => {
    const first = p.name.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
    const joined = p.name.toLowerCase().replace(/\s+/g, '')
    return first === want || joined === want || (p.handle ?? '').toLowerCase() === want
  })
  return fits.length === 1 ? fits[0] : null
}

/**
 * Read a quick add line. `today` is the Space's own day as YYYY-MM-DD.
 * A weekday word means the next one coming, never today: "fri" typed on a Friday is next Friday,
 * because "today" already says today.
 */
export function readQuickAdd(text: string, people: readonly QuickAddPerson[], today: string): QuickAddReading {
  const base = toUtc(today)
  const words = text.trim().split(/\s+/).filter(Boolean)
  const kept: string[] = []
  const unknownPeople: string[] = []
  let assignee: QuickAddPerson | null = null
  let dueDay: string | null = null
  let priority: QuickAddPriority | null = null

  for (let i = 0; i < words.length; i++) {
    const raw = words[i]
    const w = clean(raw)

    if (raw.startsWith('@') && raw.length > 1) {
      const person: QuickAddPerson | null = assignee ? null : findPerson(clean(raw), people)
      if (person) {
        assignee = person
        continue
      }
      if (!assignee) unknownPeople.push(raw)
      kept.push(raw)
      continue
    }

    if (!priority && PRIORITY_WORDS[w]) {
      priority = PRIORITY_WORDS[w]
      continue
    }

    if (!dueDay && base) {
      if (w === 'today') {
        dueDay = today
        continue
      }
      if (w === 'tomorrow' || w === 'tmrw') {
        dueDay = addDays(today, 1)
        continue
      }
      if (w in WEEKDAY_WORDS) {
        const ahead = (WEEKDAY_WORDS[w] - base.getUTCDay() + 7) % 7 || 7
        dueDay = addDays(today, ahead)
        continue
      }
      // "dec 18" or "december 18"
      const next = words[i + 1] ? clean(words[i + 1]) : ''
      if (w in MONTH_WORDS && /^\d{1,2}(st|nd|rd|th)?$/.test(next)) {
        const day = comingDate(today, MONTH_WORDS[w], parseInt(next, 10))
        if (day) {
          dueDay = day
          i++
          continue
        }
      }
      // "12/18"
      const slash = /^(\d{1,2})\/(\d{1,2})$/.exec(w)
      if (slash) {
        const day = comingDate(today, Number(slash[1]), Number(slash[2]))
        if (day) {
          dueDay = day
          continue
        }
      }
    }

    kept.push(raw)
  }

  return { title: kept.join(' ').slice(0, 200), assignee, dueDay, priority, unknownPeople }
}

/** "Fri, Dec 18": the day said back in words. */
export function quickAddDayLabel(day: string): string {
  const d = toUtc(day)
  if (!d) return day
  const month = Object.keys(MONTH_WORDS).filter((k) => k.length === 3 || k === 'may')[d.getUTCMonth()]
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  return `${cap(WEEKDAYS[d.getUTCDay()])}, ${cap(month)} ${d.getUTCDate()}`
}
