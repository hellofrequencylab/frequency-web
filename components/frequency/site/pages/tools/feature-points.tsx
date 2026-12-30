import { BuyingGuide } from './buying-guide'
import { stories, type AppId } from '../app-studio/app-stories'
import css from './sales.module.css'

export function FeaturePoints({ id }: { id: AppId }) {
  return (
    <div className={css.points}>
      {stories[id].points.map(([title, body], index) => (
        <div key={title}>
          <span aria-hidden="true">0{index + 1}</span>
          <h2>{title}</h2>
          <p>{body}</p>
        </div>
      ))}
    </div>
  )
}

// Keep the catalog on the server and pass only the rendered features to each guest editor.
export function StudioFeatures({ id }: { id: 'maps' | 'qr' }) {
  return (
    <aside className={`${css.sales} ${css.studio}`} aria-label="Full app features">
      <p className={css.kicker}>{id === 'maps' ? 'Mindmap Studio' : 'Managed QR codes'}</p>
      <p>
        {id === 'maps'
          ? 'Everything above works without an account. Sign in to keep up to 12 maps, save versions, draw them in your Space’s colors and send a view link.'
          : 'The static code above keeps its original address. Create a managed code in your Space to change its destination and see scan counts.'}
      </p>
      <FeaturePoints id={id} />
      <BuyingGuide id={id} />
    </aside>
  )
}
