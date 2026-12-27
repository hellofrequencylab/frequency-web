// Pure helpers for the one image editor (components/image-edit/image-editor.tsx, LIVE-4870).
// Colour adjustments are percentages where 100 means "unchanged", so they map straight onto the CSS /
// Canvas filter functions the editor uses for both the preview and the baked file.

export type Adjust = { brightness: number; contrast: number; saturation: number }

export const NO_ADJUST: Adjust = { brightness: 100, contrast: 100, saturation: 100 }

/** The CSS / Canvas `filter` string for an adjustment, or 'none' when nothing changed. */
export function adjustFilter(a: Adjust): string {
  const parts: string[] = []
  if (a.brightness !== 100) parts.push(`brightness(${a.brightness}%)`)
  if (a.contrast !== 100) parts.push(`contrast(${a.contrast}%)`)
  if (a.saturation !== 100) parts.push(`saturate(${a.saturation}%)`)
  return parts.length ? parts.join(' ') : 'none'
}

/** Photos the editor leaves alone: an SVG is not pixels, and redrawing a GIF would drop its animation. */
export function skipsEditing(type: string, name: string): boolean {
  return /^image\/(svg\+xml|gif)$/i.test(type) || /\.(svg|gif)$/i.test(name)
}
