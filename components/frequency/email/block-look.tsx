'use client'

// THE BLOCK'S LOOK (EMAIL-239). Daniel 12-29: "Add more controls over fonts, accents, images". Under a block's own
// fields the Design tab offers its look: the words' font, size, weight and colour; a Button's fill, ring or plain
// link and its width; a photo's width, corners, tap-through link and Edit and crop; and the block's alignment,
// card and spacing. Every step is a fixed choice stored on the block's style bag (sanitizeBlockStyle), so the
// sent email (lib/email-studio/render.ts) and this canvas read the same values, and no raw CSS or colour is ever
// stored. The canvas shows each step through data attributes styled in email-pages.css.

import { ImageEditButton } from '@/components/image-edit/image-edit-dialog'
import { safeImageUrl, type BlockStyle, type TextStyle } from '@/lib/entity-blocks/block-content'
import type { EditorBlock } from '@/lib/spaces/email-editor-core'
import { useEmailImageSource } from '@/modules/email-design/client'

interface Choice {
  value: string
  label: string
}

const SIZE: Choice[] = [{ value: 'sm', label: 'Small' }, { value: '', label: 'Normal' }, { value: 'lg', label: 'Large' }, { value: 'xl', label: 'Huge' }]
const FONT: Choice[] = [{ value: '', label: 'Theme' }, { value: 'sans', label: 'Sans' }, { value: 'serif', label: 'Serif' }, { value: 'mono', label: 'Mono' }]
const WEIGHT: Choice[] = [{ value: '', label: 'Theme' }, { value: 'normal', label: 'Light' }, { value: 'semibold', label: 'Strong' }, { value: 'bold', label: 'Bold' }]
const INK: Choice[] = [{ value: '', label: 'Theme' }, { value: 'muted', label: 'Soft' }, { value: 'accent', label: 'Accent' }]
const BUTTON: Choice[] = [{ value: '', label: 'Accent' }, { value: 'dark', label: 'Dark' }, { value: 'outline', label: 'Outline' }, { value: 'link', label: 'Link' }]
const FULL: Choice[] = [{ value: '', label: 'Fits the words' }, { value: 'full', label: 'Full width' }]
const WIDTH: Choice[] = [{ value: '', label: 'Full' }, { value: 'wide', label: 'Wide' }, { value: 'half', label: 'Half' }]
const CORNERS: Choice[] = [{ value: 'square', label: 'Square' }, { value: '', label: 'Soft' }, { value: 'round', label: 'Round' }]
const ALIGN: Choice[] = [{ value: '', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'end', label: 'Right' }]
const SPACE: Choice[] = [{ value: 'none', label: 'None' }, { value: 'sm', label: 'Small' }, { value: '', label: 'Normal' }, { value: 'lg', label: 'Large' }, { value: 'xl', label: 'Extra' }]

/** Blocks that draw no words of their own, so the Words steps are left out. */
const WORDLESS = new Set(['image', 'photoGrid', 'divider', 'button'])
/** Blocks whose one photo the Edit and crop button changes, and the content key that holds it. */
const PHOTO_KEY: Record<string, string> = { image: 'src', photoHero: 'image', callout: 'image' }

function Seg({ label, choices, value, readOnly, onPick }: { label: string; choices: Choice[]; value: string; readOnly: boolean; onPick: (v: string) => void }) {
  return (
    <div className="v em-g12">
      <span className="lab">{label}</span>
      <div className="seg em-lookseg" role="group" aria-label={label}>
        {choices.map((c) => (
          <button key={c.value || 'base'} type="button" aria-pressed={value === c.value} className={value === c.value ? 'on' : undefined} disabled={readOnly} onClick={() => onPick(c.value)}>{c.label}</button>
        ))}
      </div>
    </div>
  )
}

/** The look steps for the picked block. `onStyle` writes the style bag; `onContent` swaps an edited photo in. */
export function BlockLook({ block, readOnly, onStyle, onContent }: { block: EditorBlock; readOnly: boolean; onStyle: (s: BlockStyle) => void; onContent: (c: Record<string, unknown>) => void }) {
  const source = useEmailImageSource()
  const st: BlockStyle = block.style ?? {}
  const text: TextStyle = st.text ?? {}
  const t = block.type
  const put = (patch: Partial<BlockStyle>) => onStyle({ ...st, ...patch })
  const word = (patch: Partial<TextStyle>) => put({ text: { ...text, ...patch } })
  const photoKey = PHOTO_KEY[t]
  const photo = photoKey ? safeImageUrl(block.content?.[photoKey]) : ''
  if (t === 'divider') return null
  return (
    <div className="v em-des em-look">
      <span className="t1 em-looktitle">Style</span>
      {!WORDLESS.has(t) && (
        <>
          <Seg label="Font" choices={FONT} value={text.font ?? ''} readOnly={readOnly} onPick={(v) => word({ font: (v || undefined) as TextStyle['font'] })} />
          <Seg label="Size" choices={SIZE} value={text.size ?? ''} readOnly={readOnly} onPick={(v) => word({ size: (v || undefined) as TextStyle['size'] })} />
          <Seg label="Weight" choices={WEIGHT} value={text.weight ?? ''} readOnly={readOnly} onPick={(v) => word({ weight: (v || undefined) as TextStyle['weight'] })} />
          <Seg label="Color" choices={INK} value={text.color ?? ''} readOnly={readOnly} onPick={(v) => word({ color: (v || undefined) as TextStyle['color'] })} />
        </>
      )}
      {t === 'button' && (
        <>
          <Seg label="Button" choices={BUTTON} value={st.button ?? ''} readOnly={readOnly} onPick={(v) => put({ button: (v || undefined) as BlockStyle['button'] })} />
          {st.button !== 'link' && <Seg label="Width" choices={FULL} value={st.full ? 'full' : ''} readOnly={readOnly} onPick={(v) => put({ full: v === 'full' ? true : undefined })} />}
        </>
      )}
      {t === 'image' && <Seg label="Photo width" choices={WIDTH} value={st.width ?? ''} readOnly={readOnly} onPick={(v) => put({ width: (v || undefined) as BlockStyle['width'] })} />}
      {(t === 'image' || t === 'photoGrid' || st.background === true) && (
        <Seg label="Corners" choices={CORNERS} value={st.corners ?? ''} readOnly={readOnly} onPick={(v) => put({ corners: (v || undefined) as BlockStyle['corners'] })} />
      )}
      {photo && (
        <ImageEditButton
          src={photo}
          label="Edit and crop"
          fileName="email-photo"
          className="em-lookedit"
          disabled={readOnly}
          onEdited={async ({ file }) => {
            const fd = new FormData()
            fd.append('file', file)
            const res = await source.upload(fd)
            if ('error' in res) return res.error
            onContent({ ...block.content, [photoKey]: res.url })
            return null
          }}
        />
      )}
      {t !== 'button' && <Seg label="Line up" choices={ALIGN} value={st.align === 'center' || st.align === 'end' ? st.align : ''} readOnly={readOnly} onPick={(v) => put({ align: (v || undefined) as BlockStyle['align'] })} />}
      {t !== 'eventCard' && t !== 'circleCard' && t !== 'productCard' && (
        <div className="f em-show">
          <span className="g em-showl">Card behind it</span>
          <button className={st.background === true ? 'sw on' : 'sw'} type="button" role="switch" aria-checked={st.background === true} aria-label="Card behind it" disabled={readOnly} onClick={() => put({ background: st.background === true ? undefined : true })} />
        </div>
      )}
      <Seg label="Space above" choices={SPACE} value={st.mt ?? ''} readOnly={readOnly} onPick={(v) => put({ mt: (v || undefined) as BlockStyle['mt'] })} />
      <Seg label="Space below" choices={SPACE} value={st.mb ?? ''} readOnly={readOnly} onPick={(v) => put({ mb: (v || undefined) as BlockStyle['mb'] })} />
    </div>
  )
}

/** The look as data attributes on the canvas block, so email-pages.css can draw it the way the email will. */
export function lookData(style: BlockStyle | undefined): Record<string, string> {
  if (!style) return {}
  const d: Record<string, string> = {}
  const t = style.text
  if (t?.size) d['data-sz'] = t.size
  if (t?.weight) d['data-wt'] = t.weight
  if (t?.color) d['data-ink'] = t.color
  if (t?.font) d['data-font'] = t.font
  if (style.align && style.align !== 'start') d['data-al'] = style.align
  if (style.background === true) d['data-card'] = ''
  if (style.mt) d['data-mt'] = style.mt
  if (style.mb) d['data-mb'] = style.mb
  if (style.button) d['data-btn'] = style.button
  if (style.full) d['data-full'] = ''
  if (style.width) d['data-w'] = style.width
  if (style.corners) d['data-cn'] = style.corners
  return d
}
