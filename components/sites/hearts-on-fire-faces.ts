// The export loads its three faces from Google Fonts (tokens/fonts.css). These are the same files Google serves for that
// request (latin), byte for byte, under names of their own so no other face of the family name can win the match.
export const HOF_FACES = [
  ['HoF Display', 'SofiaSansExtraCondensed-600-800', '600 800'],
  ['HoF Body', 'Barlow-400', '400'], ['HoF Body', 'Barlow-500', '500'], ['HoF Body', 'Barlow-600', '600'], ['HoF Body', 'Barlow-700', '700'],
  ['HoF Mono', 'IBMPlexMono-400', '400'], ['HoF Mono', 'IBMPlexMono-500', '500'], ['HoF Mono', 'IBMPlexMono-600', '600'],
].map(([family, file, weight]) => `@font-face{font-family:"${family}";src:url(/sites/hearts-on-fire/fonts/${file}.woff2) format("woff2");font-weight:${weight};font-style:normal;font-display:swap}`).join('')
