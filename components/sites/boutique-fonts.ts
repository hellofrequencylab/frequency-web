import { Mona_Sans, Playfair } from 'next/font/google'

// THE BOUTIQUE FACES (Shear's faces, under Boutique's own --font-btq-* names), loaded ONLY on a Boutique website (components/sites/site-page.tsx)
// and in the website editor's preview, never from app/layout.tsx (a face registered there rides every route, DEPLOY-SAFETY). Both are
// SIL OFL 1.1; next/font self-hosts them and sets the --font-btq-* variables on the site root through BOUTIQUE_FONT_CLASS.
// lib/theme/boutique.ts reads those with the named faces as fallbacks.
//
//   · Playfair 2.0 (Claus Eggers Sørensen's 2023 redraw, not Playfair Display), variable on opsz, wdth and wght, roman and italic:
//     display set wide (wdth 112.5), light (300) and at opsz 1200; titles at opsz 36 to 48; the italic exhale at wdth 104.
//   · Mona Sans, variable on wdth and wght: body at normal width, every uppercase label expanded (font-stretch 125%).
//
// Not imported by components/sites/site-chrome.tsx, which the suite renders: next/font needs Next's compiler.

const display = Playfair({ subsets: ['latin'], style: ['normal', 'italic'], axes: ['opsz', 'wdth'], variable: '--font-btq-display', display: 'swap', preload: false })
const sans = Mona_Sans({ subsets: ['latin'], axes: ['wdth'], variable: '--font-btq-sans', display: 'swap', preload: false })

/** The class that sets the two --font-btq-* variables; put it on the Boutique site root. */
export const BOUTIQUE_FONT_CLASS = [display, sans].map((f) => f.variable).join(' ')
