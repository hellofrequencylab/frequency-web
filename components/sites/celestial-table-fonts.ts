import { Fraunces, Marcellus, Outfit } from 'next/font/google'

// These faces are registered only in the website editor for The Celestial Table Space. The public pages load the export's own
// files (public/sites/celestial-table/fonts) under their own family names; next/font self-hosts the same faces here:
// Fraunces (variable, with its SOFT and WONK axes, roman and italic) for display and body, Outfit for labels, and Marcellus,
// the export's stand-in for its voice face Cartin.
const display = Fraunces({ subsets: ['latin'], style: ['normal', 'italic'], axes: ['SOFT', 'WONK', 'opsz'], variable: '--font-ct-display', display: 'swap', preload: false })
const sans = Outfit({ subsets: ['latin'], variable: '--font-ct-sans', display: 'swap', preload: false })
const accent = Marcellus({ subsets: ['latin'], weight: ['400'], variable: '--font-ct-accent', display: 'swap', preload: false })

export const CT_FONT_CLASS = [display, sans, accent].map((font) => font.variable).join(' ')
