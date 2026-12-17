// THE THEME SHARE CARDS (LIVE-2114): one Stage share card per /themes page, drawn by
// scripts/render/theme-share-cards.render.tsx from lib/og/stage-card.tsx and committed as static files.
// The page's metadata reads `image`; the render script reads the rest. A leaf module: no imports, so the
// SEO entries can read it without pulling anything into the routes that use them.

interface ThemeShareCard {
  /** The theme's code id. */
  id: string
  /** The name on the card, as visitors see it. */
  name: string
  /** The one serif-italic line. */
  line: string
  /** The cover photo, a path under public/. */
  cover: string
  /** The committed card, a path under public/. */
  image: string
}

const card = (id: string, name: string, line: string, cover: string): ThemeShareCard => ({
  id,
  name,
  line,
  cover,
  image: `/brand/theme-share/${id}.jpg`,
})

export const THEME_SHARE_CARDS: readonly ThemeShareCard[] = [
  card('new-world', 'New World', 'Design it once. Same theme everywhere.', '/sites/new-world/photos/circle-sunrise.webp'),
  card('bold', 'Bold', 'Dark, graphic and direct. Say it loud.', '/brand/frequency/photos/gathering-12.jpg'),
  card('wildheart', 'Wildheart', 'Parchment, violet and a sky that turns with the year.', '/brand/wildheart/photos/sisters-shore.jpg'),
  card('network-kit', 'Network', 'Paper, ink and one solid color. Thirteen ways in.', '/sites/network-kit/photos/photo-01.jpg'),
  card('temple-kit', 'Temple', 'A lime-washed house. Warm and unhurried.', '/sites/temple-kit/photos/photo-01.jpg'),
  card('midnight', 'Nocturne', 'After dark. One violet light on true black.', '/sites/midnight/photos/nature-dunes.jpg'),
  card('designer', 'Designer', 'Limewash and daylight, with one ochre accent.', '/sites/designer/photos/dz-designer-kitchen-hero.webp'),
  // Honey and Mindless wear Frequency's own photos (owner 2026-11-18 and 2026-11-19).
  card('free-human', 'Honey', 'Limewash, honey light and a gilt arch.', '/brand/frequency/photos/boc-circle-sunset.jpg'),
  card('mindless', 'Mindless', 'Warm ink, bone and one paint. Unwind your mind.', '/sites/mindless/photos/hero-pink.jpg'),
  // Travel wears the design export's own pictures (LIVE-3245).
  card('travel', 'Travel', 'Paper and sea by day, dusk at the water by night.', '/sites/travel/photos/cove.webp'),
  // Co-Work wears its own drawing (LIVE-4286): the theme carries no photos.
  card('cowork', 'Co-Work', 'Work side by side, on purpose.', '/sites/cowork/illustrations/circle-table.svg'),
  // Celestial wears The Celestial Table's own table photographs (owner card 2026-12-16, LIVE-4343).
  card('celestial', 'Celestial', 'Parchment, gilt and candlelight. A table that turns with the seasons.', '/sites/celestial-table/photos/solstice-table.jpg'),
  card('craftsman', 'Craftsman', 'Workshop leather under redwood shade, stitched by hand.', '/sites/craftsman/photos/workshop-bench.webp'),
  // Alloy wears its own sample art (LIVE-4293): plain metal pieces on a workbench, never a real maker's photographs.
  card('alloy', 'Alloy', 'Charred steel, cream ink and a plate of bright metal.', '/sites/alloy/samples/workbench.svg'),
  // Boutique wears its own design stock (LIVE-4282), never Shear Karma's photographs.
  card('boutique', 'Boutique', 'Slow down, you are here. A calm home for care work.', '/sites/boutique/photos/hero-knit-portrait.webp'),
  // Services and CyberWitch were the two public theme pages with no card of their own (LIVE-3438).
  card('services', 'Services', 'Good work, done right. Booked in a tap.', '/sites/services/hero-squeegee.webp'),
  card('cyberwitch', 'CyberWitch', 'Concrete, chain-link and one neon light.', '/sites/cyberwitch/photos/hero-hex.jpg'),
]

/** The share image for a theme's page, or undefined when it has none (the page keeps the root card). */
export function themeShareImage(id: string): string | undefined {
  return THEME_SHARE_CARDS.find((c) => c.id === id)?.image
}
