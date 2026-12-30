import { memo } from 'react'
import type { AppId } from '../app-studio/app-stories'

const ink = 'var(--fq-uv-700, var(--color-ink))',
  paper = 'var(--fq-linen, var(--color-on-ink))',
  lime = `color-mix(in srgb, var(--fq-uv-lime, var(--color-success)) 62%, ${paper})`,
  coral = `color-mix(in srgb, var(--fq-th-ember, var(--color-danger)) 76%, ${paper})`,
  blue = 'var(--fq-uv-sky, var(--color-info-bg))',
  aqua = `color-mix(in srgb, var(--fq-uv-cyan, var(--color-info)) 67%, ${paper})`,
  gold = 'var(--fq-sun, var(--color-signal))',
  mint = `color-mix(in srgb, var(--fq-th-teal, var(--color-primary)) 72%, ${paper})`,
  pink = `color-mix(in srgb, var(--fq-uv-magenta, var(--color-broadcast)) 35%, ${paper})`
const palettes = {
  maps: aqua,
  qr: lime,
  spot: coral,
  events: gold,
  chart: blue,
  book: mint,
  time: coral,
  circles: aqua,
  cards: gold,
  door: blue,
  members: lime,
  shop: coral,
  give: pink,
  web: blue,
  learn: aqua,
  staff: lime,
  messages: gold,
  drive: mint,
  insight: aqua,
  program: coral,
  audio: pink,
  partner: blue,
  network: gold,
  hunt: lime,
  guide: aqua,
  device: mint,
  market: gold,
}
function Code() {
  return (
    <g fill={ink} stroke="none">
      {[
        [0, 0],
        [38, 0],
        [0, 38],
      ].map(([x, y]) => (
        <g transform={'translate(' + x + ' ' + y + ')'} key={x + '-' + y}>
          <rect width="26" height="26" rx="4" />
          <rect x="5" y="5" width="16" height="16" fill={paper} />
          <rect x="9" y="9" width="8" height="8" />
        </g>
      ))}
      <path d="M29 4h6v14h-6zM4 29h13v6H4zM21 29h9v-8h5v14H21zM30 39h6v18h-6zM39 30h13v6h-7v7h-6zM48 39h7v9h9v6H48zM40 47h5v12h7v5H39zM58 29h6v13h-6zM57 58h7v6h-7z" />
    </g>
  )
}
function Person({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <circle r="24" fill={color} />
      <circle cy="-6" r="8" fill={paper} />
      <path d="M-16 17q16-30 32 0q-16 15-32 0Z" fill={paper} />
    </g>
  )
}
function Spark({ x, y }: { x: number; y: number }) {
  return (
    <path
      transform={'translate(' + x + ' ' + y + ')'}
      d="M0-13Q1-1 11 0Q1 1 0 13Q-1 1-11 0Q-1-1 0-13Z"
      fill={paper}
      strokeWidth="2"
    />
  )
}
function Check() {
  return (
    <g transform="translate(217 121) rotate(7)">
      <circle r="25" fill={ink} cy="4" />
      <circle r="25" fill={lime} />
      <path d="M-11 0l8 8 15-17" fill="none" strokeWidth="5" />
    </g>
  )
}
function Scene({ id }: { id: AppId }) {
  switch (id) {
    case 'maps':
      return (
        <>
          <path d="M86 49Q125 46 146 91T237 130M97 141Q140 145 150 90T237 47" fill="none" strokeWidth="4" />
          {[
            [85, 45, paper],
            [233, 44, gold],
            [88, 140, coral],
            [236, 135, paper],
            [159, 92, lime],
          ].map(([x, y, c], i) => (
            <g key={x} transform={'translate(' + x + ' ' + y + ') rotate(' + (i % 2 ? 6 : -6) + ')'}>
              <rect x="-31" y="-13" width="68" height="36" rx="13" fill={ink} />
              <rect x="-34" y="-18" width="68" height="36" rx="13" fill={c as string} />
              <path d="M-17-3h34M-17 5h21" />
            </g>
          ))}
        </>
      )
    case 'qr':
      return (
        <g transform="rotate(-8 160 90)">
          <path d="M112 146l32-115h56l58 115Z" fill={blue} />
          <path d="M82 151l32-120h100l-32 120Z" fill={ink} />
          <rect x="100" y="26" width="117" height="122" rx="13" fill={paper} />
          <g transform="translate(119 39) scale(1.22)">
            <Code />
          </g>
          <path d="M133 132h49" strokeWidth="6" />
        </g>
      )
    case 'chart':
      return (
        <>
          <circle cx="160" cy="90" r="68" fill={ink} />
          <circle cx="160" cy="90" r="52" fill="none" stroke={aqua} />
          <path d="M142 49a44 44 0 1 0 59 57 44 44 0 0 1-59-57" fill={gold} />
          <ellipse
            cx="160"
            cy="90"
            rx="109"
            ry="26"
            transform="rotate(-19 160 90)"
            fill="none"
            stroke={paper}
          />
          <circle cx="245" cy="43" r="12" fill={coral} />
          <Spark x={181} y={66} />
        </>
      )
    case 'events':
    case 'time':
    case 'book':
    case 'partner':
      return (
        <g transform="rotate(-7 160 90)">
          {id === 'partner' && (
            <rect x="90" y="36" width="155" height="110" fill={aqua} rx="14" transform="rotate(23 160 90)" />
          )}
          <rect x="84" y="39" width="150" height="112" rx="15" fill={ink} />
          <rect x="80" y="34" width="150" height="112" rx="15" fill={paper} />
          <path d="M80 65V49q0-15 15-15h120q15 0 15 15v16Z" fill={id === 'events' ? coral : blue} />
          <path d="M115 24v21m80-21v21" strokeWidth="8" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <rect
              key={i}
              x={98 + (i % 4) * 31}
              y={78 + Math.floor(i / 4) * 28}
              width="21"
              height="18"
              rx="5"
              fill={i === 2 ? gold : paper}
            />
          ))}
          {id === 'time' ? (
            <>
              <circle cx="218" cy="121" r="32" fill={lime} />
              <path d="M218 101v20l14 7" fill="none" />
            </>
          ) : id === 'events' ? (
            <g transform="translate(214 123) rotate(21)">
              <path d="M-46-19h92v11a8 8 0 0 0 0 16v11h-92V8a8 8 0 0 0 0-16Z" fill={aqua} />
              <path d="M20-19v38" strokeDasharray="4 5" />
              <Spark x={-12} y={0} />
            </g>
          ) : (
            <Check />
          )}
        </g>
      )
    case 'spot':
    case 'cards':
    case 'members':
    case 'staff':
    case 'door':
      return (
        <g transform="rotate(-7 160 90)">
          <rect x="78" y="46" width="172" height="106" rx="18" fill={ink} />
          <rect x="72" y="40" width="172" height="106" rx="18" fill={paper} />
          {id === 'spot' ? (
            <>
              <Person x={158} y={50} color={gold} />
              <rect x="100" y="82" width="116" height="19" rx="9" fill={aqua} />
              <rect x="100" y="111" width="116" height="19" rx="9" fill={lime} />
              <path d="M194 92h10m-5-5 5 5-5 5" fill="none" />
            </>
          ) : (
            <>
              <Person x={114} y={85} color={coral} />
              <path d="M94 123h41" />
              {id === 'cards' || id === 'door' ? (
                <g transform="translate(158 60)">
                  <Code />
                </g>
              ) : (
                <path d="M156 72h64m-64 16h44m-44 16h53" />
              )}
              {id === 'staff' ? <Person x={205} y={129} color={gold} /> : id !== 'cards' && <Check />}
            </>
          )}
        </g>
      )
    case 'network':
    case 'circles':
      return (
        <>
          <path d="M161 43 98 125h124Z" fill="none" strokeDasharray={id === 'network' ? '7 6' : undefined} />
          <Person x={161} y={43} color={paper} />
          <Person x={98} y={125} color={coral} />
          <Person x={222} y={125} color={lime} />
          <Spark x={160} y={94} />
        </>
      )
    case 'shop':
    case 'market':
      return (
        <g transform="rotate(-8 160 90)">
          <path d="M99 57h124l17 95H84Z" fill={ink} />
          <path d="M97 53h118l16 94H80Z" fill={paper} />
          <path d="M128 65V51a28 28 0 0 1 56 0v14" fill="none" strokeWidth="6" />
          <circle cx="155" cy="106" r="27" fill={id === 'shop' ? gold : lime} />
          <path d="M141 104q14 24 28 0M146 94v3m18-3v3" fill="none" />
        </g>
      )
    case 'give':
      return (
        <g transform="rotate(-8 160 90)">
          <ellipse cx="160" cy="133" rx="79" ry="21" fill={gold} />
          <ellipse cx="160" cy="118" rx="79" ry="21" fill={paper} />
          <path d="M160 114C44 51 137 4 160 48C191 5 274 52 160 114Z" fill={coral} />
        </g>
      )
    case 'drive':
    case 'messages':
    case 'guide':
      return (
        <g transform="rotate(-6 160 90)">
          <rect x="74" y="58" width="157" height="89" rx="13" fill={ink} />
          <rect x="70" y="52" width="157" height="89" rx="13" fill={paper} />
          {id === 'drive' ? (
            <path d="M74 58 148 112 223 58M75 135l49-39m98 39-49-39" fill="none" />
          ) : (
            <path d="M92 90h46M92 107h100" />
          )}
          <path
            d="M153 27h84q14 0 14 14v30q0 12-14 12h-47l-23 17V83h-14q-14 0-14-12V41q0-14 14-14Z"
            fill={id === 'guide' ? lime : coral}
          />
          <path d="M173 55h44" strokeDasharray="1 20" strokeWidth="8" />
        </g>
      )
    case 'audio':
      return (
        <g transform="rotate(-12 160 90)">
          <path d="M152 87v61m-32 0h64M110 72v13a42 42 0 0 0 84 0V72" fill="none" strokeWidth="7" />
          <rect x="123" y="22" width="58" height="88" rx="29" fill={gold} />
          <path d="M124 50h18m-18 14h18m-18 14h18M82 60v26m-12-20v14m152-20v26m12-20v14" strokeWidth="5" />
        </g>
      )
    case 'learn':
    case 'program':
      return (
        <g transform="rotate(-7 160 90)">
          <path d="M67 41h186v108H67Z" fill={ink} />
          <path d="M68 34q46-12 92 9 46-21 92-9v105q-46-12-92 9-46-21-92-9Z" fill={paper} />
          <path d="M160 43v105M86 88h50m-50 13h36m59-40h52m-52 15h45m-45 15h53" />
          <rect x="86" y="49" width="52" height="24" rx="5" fill={gold} />
          <path d="M193 30v39l10-9 10 9V27Z" fill={coral} />
          {id === 'program' && <Check />}
        </g>
      )
    case 'device':
      return (
        <g transform="rotate(11 160 90)">
          <rect x="112" y="20" width="86" height="141" rx="16" fill={ink} />
          <rect x="106" y="16" width="86" height="141" rx="16" fill={paper} />
          <path
            d="M137 28h24m-24 115h24M139 71q17 15 0 30m12-41q30 26 0 52m62-54q25 23 0 46m13-60q39 37 0 74"
            strokeWidth="5"
            fill="none"
          />
        </g>
      )
    case 'hunt':
      return (
        <>
          <path d="M64 47l64-18 64 18 64-18v104l-64 18-64-18-64 18Z" fill={paper} />
          <path d="M128 29v104m64 18V47" stroke={blue} />
          <path d="M84 112Q140 23 147 92t76-8" fill="none" strokeDasharray="5 7" />
          <path d="M214 97q-47-57 0-59 47 2 0 59Z" fill={coral} />
          <circle cx="214" cy="59" r="8" fill={paper} />
        </>
      )
    case 'web':
    case 'insight':
      return (
        <g transform="rotate(-5 160 90)">
          <rect x="69" y="39" width="190" height="115" rx="14" fill={ink} />
          <rect x="64" y="33" width="190" height="115" rx="14" fill={paper} />
          <path d="M65 59h188M83 46h24" strokeDasharray="1 10" strokeWidth="5" />
          <path d="M64 59h190" />
          {id === 'web' ? (
            <>
              <rect x="80" y="74" width="70" height="57" fill={lime} rx="6" />
              <path d="M167 78h65m-65 16h46" />
              <rect x="167" y="110" width="48" height="20" rx="10" fill={coral} />
            </>
          ) : (
            <path d="M85 130V96h24v34h18V84h24v46h18v-28h24v28h18V71h24v59Z" fill={gold} />
          )}
        </g>
      )
  }
}
/** The apps that have their own drawing. Anything else borrows a sibling's (see app-art.ts). */
export const illustrated = Object.keys(palettes) as AppId[]
/** `crop` fills its box by cutting the edges (a banner or a square thumb); `fill` fills its height and
 *  shows the whole scene on the app's own colour (a wide hero). Neither keeps the 16:9 default. */
export const Illustration = memo(function Illustration({ id, crop = false, fill = false }: { id: AppId; crop?: boolean; fill?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 320 180"
      width="320"
      height="180"
      preserveAspectRatio={crop ? 'xMidYMid slice' : undefined}
      style={{ display: 'block', width: '100%', ...(crop || fill ? { height: '100%' } : { height: 'auto' }), background: palettes[id] }}
      stroke={ink}
      strokeWidth="3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <circle cx="160" cy="90" r="81" fill={paper} opacity=".25" stroke="none" />
      <Spark x={47} y={100} />
      <Spark x={271} y={65} />
      <path d="M56 34l8 8m-18 7 11 3m202 81 8 9m-17-3 3 11" fill="none" />
      <Scene id={id} />
    </svg>
  )
})
