import { Anton, Cormorant_Garamond, Hanken_Grotesk } from 'next/font/google'

// These faces are registered only on a Daniel Tyack site. next/font self-hosts the selected subsets and weights.
// The supplied design system assigns Anton to display, Hanken Grotesk to body/UI, and Cormorant Garamond italic to the lede.
const display = Anton({ subsets: ['latin'], weight: ['400'], variable: '--font-dt-display', display: 'swap', preload: false })
const body = Hanken_Grotesk({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-dt-body', display: 'swap', preload: false })
const voice = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500'], style: ['italic'], variable: '--font-dt-voice', display: 'swap', preload: false })

export const DANIEL_TYACK_FONT_CLASS = [display, body, voice].map((font) => font.variable).join(' ')
