import { Funnel_Display, Funnel_Sans } from 'next/font/google'

// The Travel faces (theme-contract.travel.json `fonts`): Funnel Display for headlines only and Funnel Sans for every other line,
// one family in two cuts. next/font self-hosts the weights the export's Google Fonts URL loads: Display 400/500/600/700, Sans
// 400/500/600/700 plus the 400 italic. Registered only where a page wears Travel, never preloaded.
const display = Funnel_Display({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-tv-display', display: 'swap', preload: false })
const body = Funnel_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], style: ['normal', 'italic'], variable: '--font-tv-body', display: 'swap', preload: false })

export const TRAVEL_FONT_CLASS = [display, body].map((font) => font.variable).join(' ')
