import { UsersRound, CalendarDays, Users, Store, MessagesSquare, QrCode, Workflow, CircleUserRound, CalendarRange, BookOpen, Orbit, CreditCard, ContactRound, ShoppingBag, ClipboardList, UserRoundCheck, PanelsTopLeft, Route, HeartHandshake, Podcast, Images, ChartNoAxesCombined, HandHeart, Megaphone, Compass, DoorOpen, Handshake, Globe2, Ticket, Headphones, House, Network, Sparkles, Radio, type LucideIcon } from 'lucide-react'
import type { ProductId } from '@/lib/apps/products'

export const icons: Record<ProductId, LucideIcon> = {
  staff: UsersRound,
  events: CalendarDays,
  circles: Users,
  market: Store,
  messages: MessagesSquare,
  qr: QrCode,
  maps: Workflow,
  spot: CircleUserRound,
  time: CalendarRange,
  learn: BookOpen,
  chart: Orbit,
  cards: CreditCard,
  sales: ContactRound,
  shop: ShoppingBag,
  book: ClipboardList,
  members: UserRoundCheck,
  web: PanelsTopLeft,
  program: Route,
  loyal: HeartHandshake,
  audio: Podcast,
  media: Images,
  insight: ChartNoAxesCombined,
  give: HandHeart,
  drive: Megaphone,
  hunt: Compass,
  door: DoorOpen,
  partner: Handshake,
  network: Globe2,
  pass: Ticket,
  listen: Headphones,
  housing: House,
  match: Network,
  guide: Sparkles,
  device: Radio,
}

export function AppIcon({ id }: { id: ProductId }) {
  const Icon = icons[id]
  return (
    <span className="al-icon" aria-hidden="true">
      <Icon />
    </span>
  )
}
