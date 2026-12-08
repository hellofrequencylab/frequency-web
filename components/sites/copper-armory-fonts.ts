import { Oswald, Roboto_Condensed } from 'next/font/google'

// These faces are registered only on a Conscious Copper Armory site. next/font self-hosts the subsets and weights the design sets:
// Oswald 500/700 caps for display, nav, buttons and labels; Roboto Condensed 300/400/700 for body (theme-kit/fonts.md).
const display = Oswald({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-ca-display', display: 'swap', preload: false })
const body = Roboto_Condensed({ subsets: ['latin'], weight: ['300', '400', '500', '700'], variable: '--font-ca-body', display: 'swap', preload: false })

export const COPPER_ARMORY_FONT_CLASS = [display, body].map((font) => font.variable).join(' ')
