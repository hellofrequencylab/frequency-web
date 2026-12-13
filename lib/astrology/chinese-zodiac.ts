// Chinese zodiac (year pillar), ported in spirit from Onesky's chinese-bazi system. Pure: reads
// the stored Sun longitude, no ephemeris import.
//
// The year turns at Li Chun (Start of Spring, the Sun at 315 degrees, about Feb 4), the
// solar boundary BaZi uses, as Onesky does. Popular calendars turn at Lunar New Year instead,
// so someone born between late January and Feb 4 may know a different animal; the card says
// "solar year" for that reason.

const ANIMALS = [
  'Rat', 'Ox', 'Tiger', 'Rabbit', 'Dragon', 'Snake',
  'Horse', 'Goat', 'Monkey', 'Rooster', 'Dog', 'Pig',
] as const
type Animal = (typeof ANIMALS)[number]

type FiveElement = 'Wood' | 'Fire' | 'Earth' | 'Metal' | 'Water'
const STEM_ELEMENT: FiveElement[] = ['Wood', 'Wood', 'Fire', 'Fire', 'Earth', 'Earth', 'Metal', 'Metal', 'Water', 'Water']

export interface ChineseYear {
  /** The solar year the birth falls in (may be the calendar year minus one). */
  year: number
  animal: Animal
  element: FiveElement
  polarity: 'Yang' | 'Yin'
}

const mod = (n: number, m: number) => ((n % m) + m) % m

/**
 * The Chinese year for a 'YYYY-MM-DD' birth date and that day's Sun longitude (from the stored
 * sky). Before Li Chun (Jan, or Feb with the Sun short of 315 degrees) it is the prior year.
 */
export function chineseYear(date: string, sunLongitude: number): ChineseYear | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim())
  if (!m || !Number.isFinite(sunLongitude)) return null
  const calYear = Number(m[1])
  const month = Number(m[2])
  const beforeLiChun = month === 1 || (month === 2 && sunLongitude >= 270 && sunLongitude < 315)
  const year = beforeLiChun ? calYear - 1 : calYear
  const stem = mod(year - 4, 10)
  return {
    year,
    animal: ANIMALS[mod(year - 4, 12)],
    element: STEM_ELEMENT[stem],
    polarity: stem % 2 === 0 ? 'Yang' : 'Yin',
  }
}


const idx = (a: Animal) => ANIMALS.indexOf(a)
const pairKey = (a: Animal, b: Animal) => [idx(a), idx(b)].sort((x, y) => x - y).join('-')

const SIX_HARMONIES = new Set(
  ([['Rat', 'Ox'], ['Tiger', 'Pig'], ['Rabbit', 'Dog'], ['Dragon', 'Rooster'], ['Snake', 'Monkey'], ['Horse', 'Goat']] as [Animal, Animal][])
    .map(([a, b]) => pairKey(a, b)),
)
const HARMS = new Set(
  ([['Rat', 'Goat'], ['Ox', 'Horse'], ['Tiger', 'Snake'], ['Rabbit', 'Dragon'], ['Monkey', 'Pig'], ['Rooster', 'Dog']] as [Animal, Animal][])
    .map(([a, b]) => pairKey(a, b)),
)

const GENERATES: Record<FiveElement, FiveElement> = { Wood: 'Fire', Fire: 'Earth', Earth: 'Metal', Metal: 'Water', Water: 'Wood' }
const CONTROLS: Record<FiveElement, FiveElement> = { Wood: 'Earth', Earth: 'Water', Water: 'Fire', Fire: 'Metal', Metal: 'Wood' }

type AnimalRelation = 'same' | 'six-harmony' | 'trine' | 'clash' | 'harm' | 'neutral'
type ElementRelation = 'same' | 'a-feeds-b' | 'b-feeds-a' | 'a-checks-b' | 'b-checks-a'

export interface ChinesePairing {
  animals: AnimalRelation
  elements: ElementRelation
}

export function pairChinese(a: ChineseYear, b: ChineseYear): ChinesePairing {
  let animals: AnimalRelation = 'neutral'
  const gap = mod(idx(a.animal) - idx(b.animal), 12)
  if (gap === 0) animals = 'same'
  else if (SIX_HARMONIES.has(pairKey(a.animal, b.animal))) animals = 'six-harmony'
  else if (gap === 4 || gap === 8) animals = 'trine'
  else if (gap === 6) animals = 'clash'
  else if (HARMS.has(pairKey(a.animal, b.animal))) animals = 'harm'

  let elements: ElementRelation = 'same'
  if (a.element !== b.element) {
    if (GENERATES[a.element] === b.element) elements = 'a-feeds-b'
    else if (GENERATES[b.element] === a.element) elements = 'b-feeds-a'
    else if (CONTROLS[a.element] === b.element) elements = 'a-checks-b'
    else elements = 'b-checks-a'
  }
  return { animals, elements }
}
