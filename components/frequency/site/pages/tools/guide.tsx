import { BuyingGuide } from './buying-guide'
import { FeaturePoints } from './feature-points'
import { TimePlanner } from './time-planner'
import { checklists } from './checklists'
import { DevicePreview } from './device-preview'
import { Checklist } from './checklist'
import { StarterPlan } from './starter-plan'
import { isStarterApp } from '@/lib/starter-plans/plans'
import { intentHref } from '@/lib/apps/intent'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { PRODUCTS } from '@/lib/apps/products'
import { stories, type AppId } from '../app-studio/app-stories'
import { Illustration } from './illustration'
import { description, limited, offers, starts, toolPath } from './offers'
import css from './sales.module.css'

export function ToolGuide({ id }: { id: Exclude<AppId, 'maps' | 'qr'> }) {
  const story = stories[id]
  const [, headline, scenario, next] = offers[id]
  const [name] = PRODUCTS[id]
  const restricted = limited(id)
  const action = starts[id]
  const planner = id === 'book' || id === 'time'
  const steps =
    id === 'events'
      ? [
          'Enter the meeting point, date and start time.',
          'Sign in and review who will host the event.',
          'Publish the page and share the link with guests.',
        ]
      : story.start
  return (
    <section className={css.sales}>
      <Link className={css.back} href="/tools">
        <ArrowLeft size={17} aria-hidden /> All tools
      </Link>
      <div className={css.intro}>
        <div>
          <span className={css.kicker}>
            {name} · {story.tag}
          </span>
          <h1>{headline}</h1>
          <p className={css.lede}>{description(id)}</p>
          <div className={css.actions}>
            {action && !restricted ? (
              <Link className="btn hot" href={action[0]}>
                {action[1]} <ArrowRight aria-hidden size={18} />
              </Link>
            ) : (
              <a className="btn hot" href={planner ? '#openings' : id === 'device' ? '#check-link' : '#example'}>
                {planner ? 'Plan a time' : id === 'device' ? 'Check a link' : isStarterApp(id) ? 'Start your plan' : 'Use the checklist'} <ArrowRight size={18} aria-hidden />
              </a>
            )}
            {!restricted && (
              <Link className={css.link} href={intentHref(id)}>
                Open My apps
              </Link>
            )}
          </div>
          <p className={css.note}>{story.access}</p>
        </div>
        <figure className={css.art}>
          <Illustration id={id} />
        </figure>
      </div>
      {planner && <TimePlanner key={id} book={id==='book'}/>}
      {id === 'device' && <DevicePreview />}
      <div className={css.example} id="example">
        <div>
          <span className={css.kicker}>{isStarterApp(id) ? 'Free starter plan' : 'Try the workflow'}</span>
          <h2>{name} in practice</h2>
          <p>{scenario}</p>
        </div>
        {isStarterApp(id) ? <StarterPlan key={id} app={id} /> : <Checklist key={id} items={checklists[id]} />}
      </div>
      <FeaturePoints id={id} />
      <BuyingGuide id={id} />
      <div className={css.foot}>
        <div>
          <h2>{restricted ? 'Availability' : 'Get started with ' + name}</h2>
          {restricted ? (
            <p>{story.access}</p>
          ) : (
            <>
              <ol>
                {steps.map((step) => (
                  <li key={step}>
                    <Check size={18} aria-hidden />
                    {step}
                  </li>
                ))}
              </ol>
              <div className={css.actions}>
                <Link className="btn hot" href={action?.[0] ?? intentHref(id)}>
                  {action?.[1] ?? 'Open My apps'} <ArrowRight size={18} aria-hidden />
                </Link>
                {story.tag !== 'Free' && (
                  <Link className={css.link} href="/pricing#app-catalog">
                    Compare plans
                  </Link>
                )}
              </div>
            </>
          )}
        </div>
        <Link href={toolPath(next)} className={css.pair}>
          <div className={css.art}>
            <Illustration id={next} />
          </div>
          <div>
            <span className={css.kicker}>Explore {PRODUCTS[next][0]}</span>
            <strong>
              {offers[next][1]} <ArrowRight aria-hidden size={18} />
            </strong>
          </div>
        </Link>
      </div>
      <Link href="/help" className={css.link}>
        Get help with Frequency
      </Link>
    </section>
  )
}
