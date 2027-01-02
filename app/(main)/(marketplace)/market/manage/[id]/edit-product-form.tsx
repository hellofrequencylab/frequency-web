'use client'

import { startTransition, useActionState, useState } from 'react'
import Link from 'next/link'
import { Button, buttonClasses } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { MultiImageUpload } from '@/components/ui/multi-image-upload'
import { COMMERCE_CATEGORIES, isValidCategory } from '@/lib/commerce/categories'
import { updateMyProductAction } from '@/app/(main)/marketplace/commerce-actions'

const LABEL = 'mb-1 block text-body-sm font-medium text-text'

export function EditProductForm({
  id,
  title,
  price,
  category,
  description,
  images: initialImages,
}: {
  id: string
  title: string
  price: string
  category: string
  description: string
  images: string[]
}) {
  const [state, action, pending] = useActionState(updateMyProductAction.bind(null, id), null)
  const [images, setImages] = useState(initialImages)

  return (
    // Submitted by hand so a refused save keeps what was typed (React clears a form after its action).
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        startTransition(() => action(data))
      }}
    >
      <MultiImageUpload loom loomScopeKey="mine" label="Photos" hint="Up to 8. The first one is the cover." value={images} onChange={setImages} folder="commerce-gallery" max={8} reorderable />
      <input type="hidden" name="images" value={JSON.stringify(images)} />
      <div>
        <label htmlFor="edit-title" className={LABEL}>Name</label>
        <Input id="edit-title" name="title" defaultValue={title} maxLength={200} required />
      </div>
      <div>
        <label htmlFor="edit-price" className={LABEL}>Price in dollars</label>
        <Input id="edit-price" name="price" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={price} placeholder="0" />
      </div>
      <div>
        <label htmlFor="edit-category" className={LABEL}>Category</label>
        <Select id="edit-category" name="category" defaultValue={category} emptyLabel="Choose a category">
          {/* An older listing may carry words from before the picker; keep them choosable. */}
          {category && !isValidCategory(category) && <option value={category}>{category}</option>}
          {COMMERCE_CATEGORIES.map((c) => (
            <optgroup key={c.value} label={c.label}>
              <option value={c.value}>{c.label} (general)</option>
              {c.subcategories.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </optgroup>
          ))}
        </Select>
      </div>
      <div>
        <label htmlFor="edit-description" className={LABEL}>Description</label>
        <Textarea id="edit-description" name="description" rows={6} defaultValue={description} />
      </div>
      {state?.error && <p role="alert" className="text-body-sm text-danger">{state.error}</p>}
      {state?.saved && !pending && <p role="status" className="text-body-sm text-success">Saved.</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={pending}>Save changes</Button>
        <Link href={`/market/${id}`} className={buttonClasses('secondary', 'md')}>View listing</Link>
      </div>
    </form>
  )
}
