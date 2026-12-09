import { Bricolage_Grotesque, Hanken_Grotesk } from 'next/font/google'

// These faces are registered only on a Meld page. next/font self-hosts the weights the export ships (fonts/):
// Bricolage Grotesque 600/800 for display, Hanken Grotesk 400 (and italic), 600, 700 for everything else.
const display = Bricolage_Grotesque({ subsets: ['latin'], weight: ['600', '800'], variable: '--font-meld-display', display: 'swap', preload: false })
const sans = Hanken_Grotesk({ subsets: ['latin'], weight: ['400', '600', '700'], style: ['normal', 'italic'], variable: '--font-meld-sans', display: 'swap', preload: false })

export const MELD_FONT_CLASS = [display, sans].map((font) => font.variable).join(' ')
