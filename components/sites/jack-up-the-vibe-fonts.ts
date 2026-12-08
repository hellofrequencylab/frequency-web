import { Orbitron, Questrial, Source_Serif_4, Young_Serif } from 'next/font/google'

// THE JACK UP THE VIBE FACES (the handoff's tokens/fonts.css and kit/tokens.json `fonts`), loaded ONLY on a Jack Up the Vibe website or
// Spotlight (components/sites/site-page.tsx, app/spotlight/[handle]/page.tsx), never from app/layout.tsx (a face registered there rides
// every route, DEPLOY-SAFETY). All four are SIL OFL 1.1; next/font self-hosts them and sets the --font-juv-* variables on the site root
// through JUV_FONT_CLASS. lib/theme/jack-up-the-vibe.ts reads those with the named faces as fallbacks.
//
//   · Orbitron 500 and 700: the wordmark (small caps) and every label, button, eyebrow and readout (uppercase, 11 to 13px).
//   · Young Serif 400: headlines, sentence case.
//   · Questrial 400: interface text and short descriptions.
//   · Source Serif 4 400 and italic: long reading, people speaking, and the one soft italic phrase in a headline.
//
// Not imported by components/sites/site-chrome.tsx, which the suite renders: next/font needs Next's compiler.

const display = Orbitron({ subsets: ['latin'], weight: ['500', '700'], variable: '--font-juv-display', display: 'swap', preload: false })
const heading = Young_Serif({ subsets: ['latin'], weight: '400', variable: '--font-juv-heading', display: 'swap', preload: false })
const body = Questrial({ subsets: ['latin'], weight: '400', variable: '--font-juv-body', display: 'swap', preload: false })
const serif = Source_Serif_4({ subsets: ['latin'], weight: ['400', '600'], style: ['normal', 'italic'], variable: '--font-juv-serif', display: 'swap', preload: false })

/** The class that sets the four --font-juv-* variables; put it on the Jack Up the Vibe site root. */
export const JUV_FONT_CLASS = [display, heading, body, serif].map((f) => f.variable).join(' ')
