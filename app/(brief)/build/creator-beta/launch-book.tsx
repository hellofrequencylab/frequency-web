import Link from 'next/link'
import { ArrowDown, ArrowUpRight, Check, CornerDownRight, Repeat2 } from 'lucide-react'
import { Timeline } from './timeline'
import type { Plan } from './plan'

type Path = Plan['paths'][number]
type Note = Path['start']

function Node({ name, item }: { name: string; item: Note }) {
  return (
    <div className="cb-node">
      <span className="cb-label">{name}</span>
      <h4>{item[0]}</h4>
      <p>{item[1]}</p>
    </div>
  )
}

function Fork({ join = false }: { join?: boolean }) {
  return (
    <svg className={join ? 'cb-fork cb-join' : 'cb-fork'} viewBox="0 0 200 30" preserveAspectRatio="none" aria-hidden="true">
      <path d="M100 0V7 Q100 13 94 13 H54 Q50 13 50 18 V30 M100 7 Q100 13 106 13 H146 Q150 13 150 18 V30" fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function Journey({ path }: { path: Path }) {
  return (
    <figure className="cb-chart">
      <figcaption>{path.label}</figcaption>
      <Node name="Start" item={path.start} />
      <ArrowDown size={24} aria-hidden="true" />
      <p className="cb-question">{path.question}</p>
      <Fork />
      <div className="cb-branches">
        <Node name="Yes" item={path.yes} />
        <Node name="No" item={path.no} />
      </div>
      <Fork join />
      <Node name="Next" item={path.finish} />
    </figure>
  )
}

function Scorecard({ metrics }: { metrics: Plan['metrics'] }) {
  const ceiling = Math.max(1, ...metrics.map(row => row[4]))
  return (
    <section id="scorecard">
      <span className="cb-label">04 / Friday review</span>
      <h2>Who comes <em>back?</em></h2>
      <p>Each number is a cumulative target for distinct organizers. Count a host once per row, even if they run several events.</p>
      <table>
        <caption>Monthly targets · A dash means no minimum that month</caption>
        <thead><tr><th scope="col">Host milestone</th>{['Jan', 'Feb', 'Mar'].map(m => <th key={m} scope="col">{m}</th>)}</tr></thead>
        <tbody>{metrics.map(([label, rule, jan, feb, mar]) => (
          <tr key={label}>
            <th scope="row"><details><summary>{label}</summary><p>{rule}</p></details></th>
            {[jan, feb, mar].map((value, i) => (
              <td key={i}><strong>{value || '–'}</strong>
                <span aria-hidden="true"><i style={{ width: (value / ceiling * 100) + '%' }} /></span>
              </td>
            ))}
          </tr>
        ))}</tbody>
      </table>
      <p className="cb-sub">Open a milestone for its counting rule. Check eligible hosts in the dashboard and record the pilot separately. Leave an unfinished time window pending.</p>
      <Link className="bl-btn bl-ghost" href="/admin/hosts">Review hosts <ArrowUpRight aria-hidden="true" size={17} /></Link>
    </section>
  )
}

export function LaunchBook({ plan }: { plan: Plan }) {
  return (
    <article id="top" className="cb-book">
      <header className="cb-hero">
        <div className="cb-pic" aria-hidden="true" />
        <div className="cb-lead">
          <span className="cb-label">{plan.region} · 2027</span>
          <h1>Creator <em className="bl-iri-text">Beta</em></h1>
          <p>{plan.intro}</p>
          <a href="#timeline" className="bl-btn bl-iri">Explore the timeline <ArrowDown size={17} aria-hidden="true" /></a>
        </div>
        <div className="cb-count">
          <span className="cb-label">Public launch</span><b>April 1</b>
          <span>Beta through March 31</span>
        </div>
      </header>
      <nav aria-label="Launch plan sections">
        <a href="#starting-point">Starting point</a><a href="#timeline">Timeline</a><a href="#journeys">Flowcharts</a>
        <a href="#scorecard">Targets</a><a href="#playbook">Playbook</a><a href="#launch">Launch</a>
      </nav>
      <section id="starting-point">
        <span className="cb-label">01 / December 2026</span>
        <h2>From a listing to <em>a gathering.</em></h2>
        <div className="cb-baseline">
          {plan.baseline.map(([n, label]) => <div key={label}><b>{n}</b><p>{label}</p></div>)}
        </div>
        <p className="cb-sub">Recorded activity in Frequency. Missing check-ins leave attendance unknown.</p>
      </section>
      <Timeline months={plan.months} />
      <section id="journeys">
        <span className="cb-label">03 / Two paths</span>
        <h2>One room. <em>Two decisions.</em></h2>
        <div className="cb-flows">{plan.paths.map(path => <Journey key={path.label} path={path} />)}</div>
        <p className="cb-return"><Repeat2 aria-hidden="true" />At the door, offer the next date. A second check-in connects the two gatherings.</p>
      </section>
      <Scorecard metrics={plan.metrics} />
      <section id="playbook">
        <span className="cb-label">05 / Field guide</span>
        <h2>Run the <em>pilot.</em></h2>
        {plan.sections.map(({ title, rows }, i) => (
          <details key={title} className="cb-field" open={i === 0}>
            <summary><span>{title}</span></summary>
            <dl>{rows.map(([step, body]) => (
              <div key={step}><dt><CornerDownRight size={17} aria-hidden="true" />{step}</dt><dd>{body}</dd></div>
            ))}</dl>
          </details>
        ))}
      </section>
      <section id="launch">
        <span className="cb-label"><Check size={16} aria-hidden="true" />06 / April 1, 2027</span>
        <h2>Launch <em>locally.</em></h2>
        <p>{plan.close}</p>
        <div className="cb-actions">
          <Link href="/start/host" className="bl-btn bl-iri">View the host path <ArrowUpRight size={17} aria-hidden="true" /></Link>
          <Link href="/build" className="bl-btn bl-ghost">Back to the library</Link>
        </div>
      </section>
    </article>
  )
}
