# Nunito

`Nunito-Bold.ttf` (700) is from the **Nunito** family,
licensed under the **SIL Open Font License, Version 1.1**.

- Copyright © The Nunito Project Authors (https://github.com/googlefonts/nunito).
- License: https://scripts.sil.org/OFL

The full TrueType face is bundled as the Stage share cards' glyph fallback, read locally by
`lib/og/load-stage-fonts.ts`. `stage-fonts.test.ts` checks its TrueType header and bundled path.
The unused Nunito Black and Liberation Sans Bold faces left with the retired loader.

---

# Sofia Sans Extra Condensed and Barlow

`SofiaSansExtraCondensed-ExtraBold.ttf` (800) and `Barlow-Medium.ttf` (500) are the Menswork
theme's display and body faces, both licensed under the **SIL Open Font License, Version 1.1**.

- Sofia Sans: Copyright © The Sofia Sans Project Authors (https://github.com/lettersoup/Sofia-Sans).
- Barlow: Copyright © The Barlow Project Authors (https://github.com/jpt/barlow).
- License: https://scripts.sil.org/OFL

`lib/og/load-menswork-fonts.ts` opens them for the Menswork website share card (LIVE-870) only.

---

# Stage share-card faces (`public/fonts/stage/`)

`Unbounded-Bold.ttf`, `HankenGrotesk-Medium.ttf`, `HankenGrotesk-Bold.ttf` and
`InstrumentSerif-Italic.ttf` are from the **Unbounded**, **Hanken Grotesk** and **Instrument Serif**
families, licensed under the **SIL Open Font License, Version 1.1** (https://scripts.sil.org/OFL).

They are the Latin subsets the app already ships under `app/fonts/*.woff2`, converted to plain
TrueType (Satori cannot parse WOFF2) and cut to one weight each (Satori draws a variable font at its
default instance only). `lib/og/load-stage-fonts.ts` opens them for every share card.

---

# Playfair and Mona Sans

`Playfair-Light.woff` and `Playfair-LightItalic.woff` (300) are from **Playfair** (the 2.0 redraw), and `MonaSans-Medium.woff`
(500) is from **Mona Sans**, the Shear theme's display and label faces, both licensed under the
**SIL Open Font License, Version 1.1**.

- Playfair: Copyright © The Playfair Project Authors (https://github.com/clauseggers/Playfair).
- Mona Sans: Copyright © GitHub, Inc. (https://github.com/github/mona-sans).
- License: https://scripts.sil.org/OFL

They are the Latin subsets from Fontsource, read locally by `lib/og/load-shear-card-assets.ts` for the Shear website's share card.
