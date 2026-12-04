# Member card art for InstantCard (draft)

Status of the work lives in `docs/BUILD-BACKLOG.json` (LIVE-3084 and follow-ups); this folder only holds files.

Exported from Claude Design's "Member Cards Board v3" (out for review, not approved for print).

- `bg-<card>-<side>.png`: 1088 x 713 px at 300 dpi, full bleed (CR80 plus 0.125 in each side). Variable fields are left out: name, number line, big number, QR, business logo and names, back headline and small line.
- `proof-<card>-<side>.png`: the same faces with the board's sample data, for checking.
- `sample-number-<card>.png`: the big member number as a transparent image. The Founder number is iridescent, so it prints as a per-card image, not a text field.
- `overlay-<card>-front.png`: transparent layer of everything that sits above the big number (band, badge, icons), placed over the per-card number image.
- `fields-v3.json`: position, size, font and colour of every variable layer on the board, in artboard pixels.
