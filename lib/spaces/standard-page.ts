// THE STANDARD SPACE PAGE (LIVE-3131, owner 2026-12-07: "make it the same blocks as the Daniel Tyack space"). A new
// Space's page is born in the same shape as the danieltyack Space page: who it is for, how it works, sessions and
// booking, the story beside a photo, highlights, membership, questions, a contact form, a closing call to book, then
// contact details beside the business presence. The authored blocks carry sample words written for any Space, each
// one telling the owner what to say there, so the page is never blank and nothing on it claims a fact about them.
// The data blocks (offerings, booking, memberships, faq, contact, business) read the Space's own records. PURE.

type Cell = { type: string; content?: Record<string, unknown>; style?: Record<string, unknown> }
type Row = { id: string; columns: 1 | 2; cells: Cell[][]; title?: string; headerOn?: boolean }

const one = (id: string, cell: Cell): Row => ({ id, columns: 1, cells: [[cell]] })

/** The standard page for a Space named `name` at `/spaces/<slug>`, as a node document (rows of typed cells). */
export function standardPageDocument(name: string, slug: string): { rows: Row[] } {
  const who = (name || 'this Space').trim()
  return {
    rows: [
      one('r0', { type: 'editorial', content: { eyebrow: 'Who this is for', title: 'This might be *you*', body: `Say who ${who} is for and what they are carrying when they find you. A few honest lines in your own words are enough.<br><br>Edit this block to make it yours.` } }),
      one('r1', { type: 'cardGrid', content: { eyebrow: 'How it works', title: 'Three *simple* steps', cards: [
        { icon: '01', title: 'We start', text: 'What happens first when someone comes to you.' },
        { icon: '02', title: 'We go deeper', text: 'What you do together, in plain words.' },
        { icon: '03', title: 'They leave with', text: 'What people take home from their time with you.' },
      ] } }),
      { id: 'r2', columns: 1, cells: [[
        { type: 'offerings', content: { eyebrow: 'Work with me', title: 'Sessions', ctaLabel: 'Book this session' } },
        { type: 'booking', style: { background: false } },
      ]] },
      one('r3', { type: 'zigzag', style: { mt: 'lg', mb: 'lg' }, content: { eyebrow: 'Our story', title: `How ${who} *began*`, body: 'Tell the story of how this started and why it matters to you. Add a photo of you or your work beside it.', aspect: 'vertical' } }),
      one('r4', { type: 'features', style: { mt: 'sm', mb: 'lg' }, content: { layout: 'cards', items: [
        { icon: '', title: 'Your number', text: 'something worth counting' },
        { icon: '', title: 'Your years', text: 'of doing this work' },
        { icon: '', title: '1:1', text: 'or groups, however you work' },
      ] } }),
      one('r5', { type: 'memberships', content: { eyebrow: 'On Frequency', title: 'Find us *locally*', body: `${who} lives on Frequency. Follow it to hear when new times open, join a membership, and meet the people around it.`, ctaLabel: 'Join', note: 'Join opens secure checkout. You can cancel any time.' } }),
      one('r6', { type: 'faq', content: { eyebrow: 'Questions', title: 'Good to *know*' } }),
      one('r7', { type: 'contactForm', content: { eyebrow: 'Get in touch', title: 'Send a message', body: 'Not sure where to start? Tell us a little about what you are looking for and we will write back.', messageLabel: "What's bringing you here?", submitLabel: 'Send message', successMessage: 'Thank you. Your message is in, and we will reply soon.', optInLabel: 'Email me now and then when something new opens' } }),
      one('r8', { type: 'accentBeat', content: { title: 'When you are *ready*', body: 'One clear next step. Invite people to book a time with you.', buttonLabel: 'Book a time', buttonUrl: `/spaces/${slug}/book` } }),
      { id: 'r9', columns: 2, title: 'Contact and details', headerOn: true, cells: [
        [{ type: 'contact', style: { background: false }, content: { eyebrow: 'Contact and hours' } }],
        [{ type: 'business', style: { background: false }, content: { eyebrow: 'Find us online' } }],
      ] },
    ],
  }
}

/** The block types the standard page places, in order (for probes and tests). */
export const STANDARD_PAGE_ROWS = standardPageDocument('', 'space').rows.map((r) => r.cells.flat().map((c) => c.type))
