// /discover/circles and /discover/circles/[id] under the Frequency design. The pages keep every read,
// redirect, metadata line and JSON-LD node; these bodies only draw what they read in the site kit.
//
// Every Circle shown is one the public read lists (public_circle_by_id / the discover RPC), so a
// "private" Circle, which means unlisted (docs/NAMING.md), never reaches either body. The join action
// is the same door the DAWN page uses (BETA_CTA_HREF).
//
// NO OVER-PROMISE (SCAN-1582, owner 2026-12-09). The page says what a Circle is and lists the ones that
// exist, in the order the page hands them (a meetup coming up first, lib/circles/index-order.ts). It
// prints no platform totals (the old line counted every event on Frequency beside seven Circles), no
// head count under SMALL_COUNT_FLOOR, no "Forming" badge, and no story about Circles dividing when
// they fill. A Circle's own page mentions meeting times only by pointing at the listing.

import { aboutBesideName } from '@/lib/circles/about-line'
import Link from 'next/link'
import type { PublicCircle } from '@/lib/discover'
import type { CircleKind } from '@/lib/circles/kind'
import { chapterBadge, homeCircleHref, starterHref, type CircleProgram } from '@/lib/programs/house-programs'
import { BETA_CTA_HREF, BETA_CTA_LABEL, FOUNDING_PLACE, betaJoinHrefFor } from '@/lib/site'
import { SMALL_COUNT_FLOOR } from '@/lib/circles/index-order'
import { KeepGoing } from '@/components/frequency/site/shell/keep-going'
import {
  ActionPanel,
  count,
  DetailBody,
  DirCard,
  DirChips,
  DirEmpty,
  DirGrid,
  DirHero,
  DirPage,
  DirSection,
  Fact,
  photo,
} from './dir-parts'

function circleHref(c: Pick<PublicCircle, 'slug' | 'id'>) {
  return `/discover/circles/${c.slug ?? c.id}`
}

/** The three groups, in the owner's order (2026-12-09): the Circles neighbors start come first. */
const CIRCLE_GROUPS: { kind: CircleKind; label: string; title: string; lede: string }[] = [
  {
    kind: 'community',
    label: 'Community Circles',
    title: 'Started by neighbors.',
    lede: 'Circles members started to keep their street and their town connected.',
  },
  {
    kind: 'frequency',
    label: 'House Circles',
    title: 'Frequency’s own programs.',
    lede: 'Mindless, Meld, MoFlow, Wildheart and Hearts on Fire. Open to everyone.',
  },
  {
    kind: 'business',
    label: 'From local Spaces',
    title: 'Run by local businesses and nonprofits.',
    lede: 'Studios, temples and shops that host a regular group.',
  },
]

/** A Starter Circle as the public page shows it: an idea to start from, never a group. */
interface PublicStarterIdea {
  slug: string
  name: string
  card: string
  imageUrl: string | null
}

/** How many ideas the public page shows. Two rows of three. */
const IDEA_TILES = 6

/** Starter ideas as photo cards. A signed-out reader meets the sign-in door on the way in, so the
 *  links are nofollow (SCAN-1276). */
function ideaGrid(starters: PublicStarterIdea[]) {
  return (
    <DirGrid label="Ideas to start from">
      {starters.slice(0, IDEA_TILES).map((s) => (
        <DirCard
          key={s.slug}
          href={`/circles/starter/${s.slug}`}
          rel="nofollow"
          icon="plus"
          image={s.imageUrl}
          title={s.name}
          body={s.card}
          meta={['Ready-made plan', 'Free to start']}
        />
      ))}
    </DirGrid>
  )
}

function circleGrid(circles: PublicCircle[], label: string, next?: Map<string, string>) {
  return (
    <DirGrid label={label}>
      {circles.map((c) => (
        <DirCard
          key={c.id}
          href={circleHref(c)}
          icon="circle"
          kicker={c.channel_name}
          tags={[c.type === 'online' && 'Online']}
          title={c.name}
          body={aboutBesideName(c.name, c.about)}
          meta={[
            next?.get(c.id) ? `Next: ${next.get(c.id)}` : null,
            c.member_count >= SMALL_COUNT_FLOOR ? count(c.member_count, 'member', 'members') : 'Just getting started',
            c.city,
          ]}
        />
      ))}
    </DirGrid>
  )
}

export function FrequencyCircles({
  circles,
  kinds = null,
  starters = [],
  next,
}: {
  /** Starter Circles, as ideas to start from. Empty leaves the plain Start a Circle prompt. */
  starters?: PublicStarterIdea[]
  /** Each Circle's next public meetup, already worded ("Thu 6:15 PM"). A Circle with none is absent. */
  next?: Map<string, string>
  circles: PublicCircle[]
  /** Each Circle's shelf (getPublicCircleKinds). Null draws the one flat list it drew before. */
  kinds?: Map<string, CircleKind> | null
}) {
  // The Channels these Circles gather around, as doors to each Channel's own page. Read off the
  // Circles themselves, so a chip never leads to an empty room.
  const channels = new Map<string, string>()
  for (const c of circles) if (c.channel_slug && c.channel_name) channels.set(c.channel_slug, c.channel_name)

  const channelChips = channels.size > 1 && (
    <DirChips
      label="Browse Circles by Channel"
      chips={[...channels].map(([slug, name]) => ({ href: `/discover/topics/${slug}`, label: name, on: false }))}
    />
  )
  return (
    <DirPage side="p">
      <DirHero
        crumbs={[{ label: 'Discover', href: '/discover' }, { label: 'Circles' }]}
        image={photo('day-meditation-circle.jpg')}
        title={
          <>
            Small groups, <em className="fq-iri-text">close to home.</em>
          </>
        }
        lede={`A Circle is a small group that meets regularly around one thing they like doing. Anyone can start one, and it is free. We are just getting going in ${FOUNDING_PLACE}, so the list is short. Every Circle on it is real.`}
      >
        <Link className="btn fq-iri-btn" href={BETA_CTA_HREF}>
          {BETA_CTA_LABEL}
        </Link>
        <Link className="btn btn-ghost fq-iri-rim" href="/circles/new" rel="nofollow">
          Start a Circle
        </Link>
      </DirHero>

      {kinds ? (
        <>
          {CIRCLE_GROUPS.map((g, i) => {
            const group = circles.filter((c) => (kinds.get(c.id) ?? 'business') === g.kind)
            if (group.length === 0 && g.kind !== 'community') return null
            // No neighbor has started one yet: the section is the invitation to be first, with the
            // Starter ideas as the way in (LIVE-3296). It is never an empty box.
            const first = group.length === 0
            return (
              <DirSection
                key={g.kind}
                id={i === 0 ? 'circles' : `circles-${g.kind}`}
                label={first ? 'Start a Circle' : g.label}
                meta={group.length > 0 ? count(group.length, 'Circle', 'Circles') : null}
                title={first ? 'Be the first on your street.' : g.title}
                lede={
                  first
                    ? 'Got a thing you love doing? Do it with neighbors. Pick an idea, set a regular time and invite three people. Each idea comes with a plan for the first meetup and an invite you can copy.'
                    : g.lede
                }
              >
                {i === 0 && channelChips}
                {first ? (
                  starters.length > 0 ? (
                    <>
                      {ideaGrid(starters)}
                      <div className="ctas dd-idea-ctas">
                        <Link className="btn fq-iri-btn" href="/circles/new" rel="nofollow">
                          Start a Circle
                        </Link>
                        {starters.length > IDEA_TILES && (
                          <Link className="btn btn-ghost" href="/circles/templates" rel="nofollow">
                            See all {starters.length} ideas
                          </Link>
                        )}
                      </div>
                    </>
                  ) : (
                    <DirEmpty
                      title="Yours could be the first."
                      body="Anyone can start one. Pick one activity and a regular time, then invite a few people from your street or your town."
                    >
                      <Link className="btn fq-iri-btn" href="/circles/new" rel="nofollow">
                        Start a Circle
                      </Link>
                    </DirEmpty>
                  )
                ) : (
                  circleGrid(group, g.title, next)
                )}
              </DirSection>
            )
          })}
          {/* Once neighbors have started some, the ideas move below the real Circles. */}
          {starters.length > 0 && circles.some((c) => (kinds.get(c.id) ?? 'business') === 'community') && (
            <DirSection
              id="circles-start"
              label="Start a Circle"
              title="Start one of these."
              lede="Each idea comes with a plan for the first meetup and an invite you can copy. Pick one, set a time, invite three people."
            >
              {ideaGrid(starters)}
            </DirSection>
          )}
        </>
      ) : (
        <DirSection
          id="circles"
          label="Near you"
          meta={circles.length > 0 ? count(circles.length, 'Circle', 'Circles') : null}
          title="Find the one you’d show up to."
          lede="Read each Circle’s activity, meeting times and access details. Ask the Host how to take part before you go."
        >
          {channelChips}
          {circles.length === 0 ? (
            <DirEmpty
              title="No public Circles yet."
              body="You can start with one activity and a regular time. Sign up to create a Circle and invite a few people."
            >
              <Link className="btn fq-iri-btn" href={BETA_CTA_HREF}>
                Start a Circle
              </Link>
            </DirEmpty>
          ) : (
            circleGrid(circles, 'Circles', next)
          )}
        </DirSection>
      )}

      <DirSection label="What a Circle is" title="Small on purpose.">
        <div className="blocks">
          <div className="block fq-block">
            <h3>One thing, on repeat.</h3>
            <p>A walk, a morning sit, a craft table, a game night. Same time, most weeks, in person when it can be.</p>
          </div>
          <div className="block fq-block">
            <h3>Anyone can start one.</h3>
            <p>Pick your thing and a time, then invite a few neighbors. It is free to start and free to join.</p>
          </div>
          <div className="block fq-block">
            <h3>Add a plan when you want one.</h3>
            <p>Follow a few Channels for your topics. Run a Program for a ready-made format, or take a Journey together.</p>
          </div>
        </div>
      </DirSection>

      <KeepGoing
        title="Join one, or start your own."
        body="Joining is free, and it stays free. Step inside a Circle near you, or pick an idea and invite three neighbors."
        primary={{ href: BETA_CTA_HREF, label: BETA_CTA_LABEL }}
        secondary={{ href: '/circles/new', label: 'Start a Circle' }}
      />
    </DirPage>
  )
}

export function FrequencyCircle({
  circle,
  image,
  next = null,
  program = null,
}: {
  circle: PublicCircle
  image: string | null | undefined
  /** The next public meetup, already worded ("Thu 6:15am"). Null prints nothing: no implied schedule. */
  next?: string | null
  /** The house Program this Circle belongs to (lib/programs/house-programs.ts), or null. */
  program?: CircleProgram | null
}) {
  const small = circle.member_count < SMALL_COUNT_FLOOR
  const p = program?.program ?? null
  const isHome = program?.role === 'home'
  return (
    <DirPage side="p">
      <DirHero
        crumbs={[
          { label: 'Discover', href: '/discover' },
          { label: 'Circles', href: '/discover/circles' },
          { label: circle.name },
        ]}
        image={image || photo('gathering-03.jpg')}
        title={circle.name}
        facts={
          <>
            {next && <Fact icon="clock">Next: {next}</Fact>}
            {!small && <Fact icon="user">{count(circle.member_count, 'member', 'members')}</Fact>}
            {circle.city && <Fact icon="pin">{circle.city}</Fact>}
            {circle.type === 'online' && <Fact icon="globe">Online</Fact>}
            {circle.channel_name && circle.channel_slug && (
              <Fact icon="compass">
                <Link href={`/discover/topics/${circle.channel_slug}`}>{circle.channel_name}</Link>
              </Fact>
            )}
          </>
        }
      />

      <DetailBody
        main={
          <section>
            <h2>About this Circle</h2>
            <p className="dd-prose">
              {circle.about ??
                'A small group around one shared activity. Sign up to see how it meets and how to join.'}
            </p>
            {p && (
              <p className="dd-prose">
                {isHome ? (
                  <>
                    {p.name} is a Frequency Program, and this is its home: where Frequency teaches {p.name} and
                    trains hosts. Anyone can start a {p.name} Circle where they live.
                  </>
                ) : (
                  <>
                    This Circle is a {chapterBadge(p)}: it runs {p.name}, a Frequency Program.{' '}
                    <Link href={homeCircleHref(p, 'public')}>The {p.name} home Circle</Link> is where Frequency
                    teaches it.
                  </>
                )}
              </p>
            )}
            <h2 className="dd-h2-gap">How joining works</h2>
            <div className="blocks dd-steps">
              <div className="block fq-block">
                <h3>1. Join free.</h3>
                <p>Make a free account and ask for a place. It takes about a minute.</p>
              </div>
              <div className="block fq-block">
                <h3>2. Say hi to the Host.</h3>
                <p>Ask when and where it meets, and anything else you want to know first.</p>
              </div>
              <div className="block fq-block">
                <h3>3. Show up.</h3>
                <p>Come as you are. A small group notices when someone new walks in, in a good way.</p>
              </div>
            </div>
          </section>
        }
        side={
          <ActionPanel title={`Want in on ${circle.name}?`}>
            <p>
              {small
                ? 'This Circle is just getting started, which makes now a good time to show up. Sign up to ask for a place, and message the Host with any question before you come.'
                : 'Sign up to ask for a place, and message the Host with any question before you come.'}
            </p>
            <Link className="btn fq-iri-btn" href={betaJoinHrefFor(`/circles/${circle.slug ?? circle.id}`)}>
              Join this Circle
            </Link>
            <Link className="btn btn-ghost" href="/discover/circles">
              More Circles
            </Link>
          </ActionPanel>
        }
      />

      {p ? (
        <KeepGoing
          title={`Start a ${p.name} Circle where you live.`}
          body={`${p.name} is one of Frequency’s Programs, led in each town by a member. Pick a regular time and invite three neighbors. We give you the plan, the first meetup and the invite.`}
          primary={{ href: starterHref(p), label: `Start a ${p.name} Circle` }}
          secondary={
            isHome
              ? { href: '/discover/circles', label: 'See every Circle' }
              : { href: homeCircleHref(p, 'public'), label: `Visit the ${p.name} home` }
          }
        />
      ) : (
        <KeepGoing
          title="Rather start your own?"
          body="Got a thing you love doing? Pick an idea, set a regular time and invite three neighbors. It is free, and we give you the plan for the first meetup."
          primary={{ href: '/circles/new', label: 'Start a Circle' }}
          secondary={{ href: '/discover/circles', label: 'See every Circle' }}
        />
      )}
    </DirPage>
  )
}
