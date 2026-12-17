import { Cinzel, EB_Garamond } from 'next/font/google'

// Alloy's faces, registered only on an Alloy site, its Spotlight and its editor canvas. next/font self-hosts the subsets and
// weights the alchemist's study sets: Cinzel's carved capitals (500/700) for display, nav, buttons and labels; EB Garamond
// (400/500/600/700) for body and ledes. The sheet reads them as --font-al-display and --font-al-body (lib/theme/alloy.ts).
const display = Cinzel({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-al-display', display: 'swap', preload: false })
const body = EB_Garamond({ subsets: ['latin'], weight: ['400', '500', '600', '700'], style: ['normal', 'italic'], variable: '--font-al-body', display: 'swap', preload: false })

export const ALLOY_FONT_CLASS = [display, body].map((font) => font.variable).join(' ')
