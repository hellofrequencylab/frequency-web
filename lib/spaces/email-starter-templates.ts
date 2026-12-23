// STARTER EMAIL TEMPLATES (LIVE-2684). PURE: no IO.
//
// A Space owner opening New campaign with no saved templates used to see nothing to browse (Toni QA 33:
// "I would love to look for email templates"). These are the starting points every Space gets, shown as
// cards beside the Space's own saved templates. Picking one fills the composer; the owner edits it and can
// save it as their own. Plain text with blank lines between paragraphs, the same shape the composer sends.
// Voice: docs/CONTENT-VOICE.md (warm, plain, no em dashes, no hard claims). [Brackets] mark what to fill in.

interface StarterEmailTemplate {
  id: string
  name: string
  /** One line on the card: when to send it. */
  when: string
  subject: string
  body: string
}

export const STARTER_EMAIL_TEMPLATES: readonly StarterEmailTemplate[] = [
  {
    id: 'starter-welcome',
    name: 'Welcome',
    when: 'For someone who just joined your list.',
    subject: 'Welcome in',
    body: `Hi there,

Thanks for joining us. We are really glad you are here.

Here is what to expect: [what you send and how often]. No noise, just the good stuff.

If you want to jump in right away, [your next event, offering or link] is a great place to start.

See you soon,
[Your name]`,
  },
  {
    id: 'starter-event',
    name: 'Event invite',
    when: 'Invite your people to something coming up.',
    subject: 'Join us [day]: [event name]',
    body: `Hi there,

We are getting together on [day and date] at [time] for [event name].

[Two or three lines on what happens and who it is for.]

Where: [place or online link]
Cost: [price, or free]

Save your spot here: [link]

Hope to see you there,
[Your name]`,
  },
  {
    id: 'starter-offering',
    name: 'New offering',
    when: 'Share a new session, class, product or recording.',
    subject: 'Something new: [name]',
    body: `Hi there,

We just opened [name], and you are the first to hear about it.

[What it is, in one or two lines.]

It is a good fit if [who it helps]. Here is what you get:

[First thing]
[Second thing]
[Third thing]

Take a look: [link]

[Your name]`,
  },
  {
    id: 'starter-newsletter',
    name: 'Monthly update',
    when: 'A friendly roundup of what is happening.',
    subject: '[Month] at [your Space]',
    body: `Hi there,

Here is what is happening this month.

Coming up
[Event or date, one line each]

New this month
[Anything new: an offering, a recording, a change]

One thing to try
[A small tip, practice or idea your people will like]

Thanks for being part of this,
[Your name]`,
  },
  {
    id: 'starter-thank-you',
    name: 'Thank you',
    when: 'After a purchase, a session or an event.',
    subject: 'Thank you',
    body: `Hi there,

Thank you for [joining us, your purchase, coming out]. It really means a lot.

[A line about what comes next, or how to get the most out of it.]

If you have any questions, just reply to this email. A real person reads every one.

With gratitude,
[Your name]`,
  },
  {
    id: 'starter-come-back',
    name: 'We miss you',
    when: 'For people you have not seen in a while.',
    subject: 'It has been a minute',
    body: `Hi there,

It has been a while, and we wanted to say hello.

Here is what is new since you last came by: [one or two lines].

If now is a good time to come back, [your next event or offering] is a great way in: [link]

No pressure either way. We are glad you are on the list.

[Your name]`,
  },
]

/** The parts of an uploaded file the composer can use: a subject when the file names one, and the body. */
export interface ParsedTemplateFile {
  subject: string
  body: string
}

const BLANK_RUN = /\n{3,}/g

/**
 * Read an uploaded plain-text or Markdown file into a subject and body. A first line "Subject: ..." becomes
 * the subject; otherwise a Markdown "# Heading" first line does. The rest is the body, blank lines kept.
 * PURE.
 */
export function parseTextTemplate(text: string): ParsedTemplateFile {
  const lines = (text ?? '').replace(/\r\n?/g, '\n').split('\n')
  while (lines.length && !lines[0].trim()) lines.shift()
  let subject = ''
  const first = lines[0]?.trim() ?? ''
  const subj = /^subject\s*:\s*(.+)$/i.exec(first)
  const heading = /^#{1,6}\s+(.+)$/.exec(first)
  if (subj) {
    subject = subj[1].trim()
    lines.shift()
  } else if (heading) {
    subject = heading[1].trim()
    lines.shift()
  }
  const body = lines.join('\n').replace(BLANK_RUN, '\n\n').trim()
  return { subject: subject.slice(0, 200), body }
}

const BLANKS = new Set(STARTER_EMAIL_TEMPLATES.flatMap((t) => `${t.subject}\n${t.body}`.match(/\[[^\]\n]+\]/g) ?? []))

/** The first starter blank still in a message, such as "[Your name]", or null. Only the blanks these
 *  templates print count, so an owner's own [brackets] are left alone (LIVE-4735). */
export function unfilledBlank(subject: string, body: string): string | null {
  return `${subject}\n${body}`.match(/\[[^\]\n]+\]/g)?.find((b) => BLANKS.has(b)) ?? null
}
