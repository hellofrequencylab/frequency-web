import { Barlow, IBM_Plex_Mono, Sofia_Sans_Extra_Condensed } from 'next/font/google'

// These faces are registered only in the website editor for the Hearts on Fire Space. The public pages load the export's own
// files (public/sites/hearts-on-fire/fonts) under their own family names; next/font self-hosts the same weights here:
// Sofia Sans Extra Condensed 600-800 for display, Barlow 400-700 for body, IBM Plex Mono 400-600 for labels and numerals.
const display = Sofia_Sans_Extra_Condensed({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-hof-display', display: 'swap', preload: false })
const body = Barlow({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-hof-body', display: 'swap', preload: false })
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-hof-mono', display: 'swap', preload: false })

export const HOF_FONT_CLASS = [display, body, mono].map((font) => font.variable).join(' ')
