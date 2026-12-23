// What a person already told the event questions, kept when they switch to the full form. Vera may be
// off, or they may simply prefer the form. Nothing is guessed: a title is only taken from a short
// first line, and "Tomorrow at 5am" is handed back as a reminder rather than turned into a date.

export type EventAnswers = { what: string; when: string; where: string; details: string }

const TITLE_MAX = 80

export function carryAnswers(answers: EventAnswers, writeUp = '') {
  const what = answers.what.trim()
  const [first = '', ...rest] = what.split('\n')
  const line = first.trim().replace(/[.!]+$/, '')
  const title = line.length <= TITLE_MAX ? line : ''
  const where = answers.where.trim()
  const online = /^online\.?$/i.test(where)
  const description = [title ? rest.join('\n').trim() : what, answers.details.trim(), writeUp.trim()]
    .filter(Boolean)
    .join('\n\n')
  return {
    /** Only what they gave us, so an empty answer never replaces the form's own starting value. */
    initial: {
      ...(title ? { title } : {}),
      ...(online ? { attendanceMode: 'online' as const } : where ? { location: where } : {}),
      ...(description ? { description } : {}),
    },
    /** Their own words for the time, to show beside the form. */
    when: answers.when.trim(),
  }
}
