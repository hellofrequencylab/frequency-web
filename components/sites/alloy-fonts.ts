import { Cinzel, Cinzel_Decorative, Spectral } from 'next/font/google'

// Alloy's faces, registered only on an Alloy site, its Spotlight and its editor canvas. next/font self-hosts the subsets and
// weights the forge sets: Cinzel Decorative for titles, Cinzel (500) for names, nav, buttons and labels, Spectral for reading.
// The sheet reads them as --font-al-title, --font-al-display and --font-al-body (lib/theme/alloy.ts).
const title = Cinzel_Decorative({ subsets: ['latin'], weight: ['400'], variable: '--font-al-title', display: 'swap', preload: false })
const display = Cinzel({ subsets: ['latin'], weight: ['500', '600'], variable: '--font-al-display', display: 'swap', preload: false })
const body = Spectral({ subsets: ['latin'], weight: ['300', '400', '500', '700'], style: ['normal', 'italic'], variable: '--font-al-body', display: 'swap', preload: false })

export const ALLOY_FONT_CLASS = [title, display, body].map((font) => font.variable).join(' ')
