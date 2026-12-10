// The export's own faces (fonts/, SIL OFL, public/sites/celestial-table/fonts byte for byte), under names of their own so no
// other face of the family name on the platform can win the match: Fraunces variable roman and italic, Outfit variable, and
// Marcellus, which stands in for the voice face Cartin until its licence files arrive (theme.manifest.json tokens.fonts).
export const CT_FACES = [
  ['CT Fraunces', 'Fraunces-Variable', '100 900', 'normal'],
  ['CT Fraunces', 'Fraunces-Variable-Italic', '100 900', 'italic'],
  ['CT Outfit', 'Outfit-Variable', '100 900', 'normal'],
  ['CT Marcellus', 'Marcellus-Regular', '400', 'normal'],
].map(([family, file, weight, style]) => `@font-face{font-family:"${family}";src:url(/sites/celestial-table/fonts/${file}.woff2) format("woff2");font-weight:${weight};font-style:${style};font-display:swap}`).join('')
