import { defineBlock } from '../define-block'
import { fieldsForBlock } from '../block-content'
import { contentFromFields, textOfContent } from './from-fields'

// THE EMAIL GALLERY BLOCK, ADOPTED (E1, EMAIL-238). A few photos two or three to a row, email only. Content and
// inspector fields come from the registry's own field list (./from-fields); `check:blocks` holds the rest.
export const photoGridBlock = defineBlock({
  type: 'photoGrid',
  v: 1,
  kinds: ['email'],
  reads: 'authored',
  content: contentFromFields('photoGrid'),
  fields: fieldsForBlock('photoGrid'),
  migrations: [],
  surfaces: {
    email: { density: 'standard', fields: '*' },
  },
  render: {
    web: () => import('@/components/entity-blocks/blocks/photoGrid.web'),
    email: 'registered',
  },
  toText: (content) => textOfContent(content, 'photoGrid'),
})
