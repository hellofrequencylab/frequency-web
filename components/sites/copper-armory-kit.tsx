'use client'
/* eslint-disable @next/next/no-img-element -- kit art and the owner's stored product photos are plain files on public/ and Supabase storage, never routed through /_next/image (PERF-012) */
// THE CONSCIOUS COPPER ARMORY COMPONENT KIT (LIVE-3171): every component in the Claude Design export
// "Conscious Copper Armory Design System" (components/{core,forms,layout,commerce,booking,blocks,spotlight}), typed
// from the export's own .d.ts files. Styles stay inline as the design wrote them and read only `--ca-*` tokens
// (lib/theme/copper-armory.ts), so the kit wears Night, Day and the corner and spacing dials without a stylesheet.
// Production changes from the export: links are real anchors (Button href, SiteHeader and SiteFooter hrefFor, Closer
// hrefs), forms take an async handler and show success only when it says so (SubmitResult), and the newsletter and
// contact forms carry the `company` honeypot the public contact door expects.
import * as React from 'react'
import { useKitSection } from './kit-section'
import { Input } from '@/components/ui/field'
import { Select as SelectControl } from '@/components/ui/select'

/** What a form handler returns: false or an error line keeps the form open and shows it; anything else shows the success panel. */
export type SubmitResult=void|boolean|string;
async function settle(r:SubmitResult|Promise<SubmitResult>):Promise<string|null>{try{const v=await r;if(v===false)return 'That did not go through. Please try again.';if(typeof v==='string')return v;return null;}catch{return 'That did not go through. Please try again.';}}
const HONEYPOT:React.CSSProperties={position:'absolute',left:'-10000px',width:1,height:1,overflow:'hidden'};

/** Underlined copper text link (e.g. "Quick View"). */
export interface TextLinkProps{children:React.ReactNode;href?:string;onClick?:(e:React.MouseEvent<HTMLAnchorElement>)=>void;style?:React.CSSProperties;}

/** Brushed-copper plate button — the brand's only button style. */
export interface ButtonProps{
  children:React.ReactNode;
  /** Small second line, e.g. "(DM FOR CUSTOM SIZING)" */
  sublabel?:string;
  /** Trailing icon node (e.g. the anvil image) */
  icon?:React.ReactNode;
  /** copper = main plate; quiet = copper outline for a second action or on an image; disabled = steel plate (sold out) */
  variant?:'copper'|'quiet'|'disabled';
  size?:'sm'|'md'|'lg';
  /** Fill container width (product cards) */
  block?:boolean;
  disabled?:boolean;
  /** Use "submit" inside forms */
  type?:'button'|'submit';
  /** Render as a link to this address (keeps the plate look) */
  href?:string;
  /** Open the link in a new tab */
  external?:boolean;
  onClick?:()=>void;
  style?:React.CSSProperties;
}

/** Live-stock badge overlaid on the top-right of product photos. */
export interface StockBadgeProps{
  children:React.ReactNode;
  /** Small parenthetical second line, e.g. "(FIT ON THE SPOT)" */
  sublabel?:string;
  tone?:'limited'|'inStock'|'soldOut';
  style?:React.CSSProperties;
}

/** Full-width copper-outlined announcement strip above the product grid. */
export interface NoticeBarProps{
  children:React.ReactNode;
  /** Show the yellow caution glyph (default true) */
  warning?:boolean;
  style?:React.CSSProperties;
}

/** Hairline-ruled disclosure list for FAQ, care and product details. */
export interface AccordionProps{
  items:{title:string;body:React.ReactNode}[];
  /** Index open on mount; -1 for none. Default 0. */
  defaultOpen?:number;
  /** Allow several panels open at once */
  multiple?:boolean;
  style?:React.CSSProperties;
}

/** Honest empty state for a live-data block that is on but has no rows yet: one plain line in a dashed frame. */
export interface EmptyStateProps{
  children:React.ReactNode;
  /** Optional TextLink or small Button on the right */
  action?:React.ReactNode;
  style?:React.CSSProperties;
}

/** Labelled text input or textarea: inset dark well, copper hairline, copper glow on focus. */
export interface FieldProps{
  label?:string;
  /** Helper line under the field */
  hint?:string;
  /** Error line; replaces hint and turns the border ember */
  error?:string;
  /** Render a textarea */
  multiline?:boolean;
  rows?:number;
  type?:string;
  value?:string;
  defaultValue?:string;
  onChange?:(value:string)=>void;
  placeholder?:string;
  name?:string;
  required?:boolean;
  disabled?:boolean;
  style?:React.CSSProperties;
}

/** Labelled native select in the same inset well as Field, with a copper chevron. */
export interface SelectProps{
  label?:string;
  hint?:string;
  error?:string;
  options:(string|{value:string;label:string})[];
  value?:string;
  defaultValue?:string;
  onChange?:(value:string)=>void;
  /** Disabled first option shown when nothing is chosen */
  placeholder?:string;
  name?:string;
  required?:boolean;
  disabled?:boolean;
  style?:React.CSSProperties;
}

/** Checkbox with label; checked state is a small copper plate with a dark tick. */
export interface CheckboxProps{
  children:React.ReactNode;
  checked?:boolean;
  defaultChecked?:boolean;
  onChange?:(checked:boolean)=>void;
  name?:string;
  disabled?:boolean;
  style?:React.CSSProperties;
}

/** Email capture for restock and pop-up dates: title, blurb, inline Field + Button, success state. */
export interface NewsletterSignupProps{
  title?:string;
  blurb?:React.ReactNode;
  placeholder?:string;
  cta?:string;
  /** Message shown after a valid submit */
  success?:string;
  onSubmit?:(email:string,company:string)=>SubmitResult|Promise<SubmitResult>;
  style?:React.CSSProperties;
}

export interface HeroProps{
  title:React.ReactNode;
  lede?:React.ReactNode;
  /** Render the lede as uppercase Oswald (ethos / education pages) */
  ledeCaps?:boolean;
  /** Background texture URL (assets/textures/wood-dark.png) */
  texture?:string;
  /** Spark photo strip URL for the right edge (assets/textures/sparks.png) */
  sparks?:string;
  /** Add the orange ember glow in the bottom-right corner */
  embers?:boolean;
  /** CTA row */
  children?:React.ReactNode;
  /** Right-hand slot beside the text, e.g. a featured product photo. Wraps under the text on narrow screens. */
  media?:React.ReactNode;
  /** Preferred width of the media slot in px. Default 400. */
  mediaWidth?:number;
  style?:React.CSSProperties;
}

/** Page band: a small copper-ruled label, a forged caps title, an optional link on the right, then content. Centres on a 1240px column. */
export interface SectionProps{
  /** Anchor id */
  id?:string;
  /** Small caps label, e.g. "What is on" */
  label?:string;
  title?:React.ReactNode;
  /** Right-aligned slot in the header row, usually a TextLink */
  aside?:React.ReactNode;
  /** sunken = darker inset band with hairlines */
  tone?:'plain'|'sunken';
  /** Horizontal padding. Default var(--ca-page-inset). */
  inset?:string;
  children?:React.ReactNode;
  style?:React.CSSProperties;
}

/** Closing call: one forged line over an ember glow, the large copper plate and an optional text link. Always dark, in both modes. */
export interface CloserProps{
  line:React.ReactNode;
  primary?:string;
  onPrimary?:()=>void;
  /** Address of the primary button */
  primaryHref?:string;
  secondary?:string;
  onSecondary?:()=>void;
  /** Address of the secondary link */
  secondaryHref?:string;
  /** Trailing icon for the button (the anvil) */
  icon?:React.ReactNode;
  inset?:string;
  style?:React.CSSProperties;
}

/** Dark top bar with the brand name (optionally the eagle mark) and uppercase nav, underlined by a copper rule. */
export interface SiteHeaderProps{
  brand?:string;
  /** URL of assets/logo-mark.png */
  logo?:string;
  links?:string[];
  active?:string;
  onNavigate?:(link:string)=>void;
  /** Real page address for a nav label; anchors keep working without script */
  hrefFor?:(link:string)=>string;
  /** Address of the brand mark (home) */
  homeHref?:string;
  /** Address of the CTA button */
  ctaHref?:string;
  /** Shows "Cart (n)" at the end of the nav when onCart is set */
  cartCount?:number;
  onCart?:()=>void;
  /** Label of the one primary button at the end of the nav, e.g. "Book" */
  cta?:string;
  onCta?:()=>void;
  /** Horizontal padding (CSS length) to align the bar with a centred page column */
  gutter?:string;
  /** Viewport width (px) below which the nav collapses behind a Menu toggle. Default 860. */
  collapseAt?:number;
  /** bar = full-width with a copper rule; pill = inset floating bar with a copper outline */
  variant?:'bar'|'pill';
  style?:React.CSSProperties;
}

/** Closing band: brand block, link columns, an optional slot (NewsletterSignup) and a small legal line. */
export interface SiteFooterProps{
  brand?:string;
  /** URL of assets/logo-mark.png */
  logo?:string;
  tagline?:React.ReactNode;
  columns?:{title:string;links:string[]}[];
  onNavigate?:(link:string)=>void;
  /** Real page address for a footer label */
  hrefFor?:(link:string)=>string;
  /** Small line under the rule */
  note?:React.ReactNode;
  /** Last grid cell (NewsletterSignup) */
  children?:React.ReactNode;
  /** Horizontal padding (CSS length) to align with a centred page column */
  gutter?:string;
  /** full = brand, columns, slot, note; minimal = one row with brand and note */
  variant?:'full'|'minimal';
  style?:React.CSSProperties;
}

/** Product photo viewer: one large photo with a row of thumbnails beneath. */
export interface ProductGalleryProps{
  /** Photo URLs, or {src, position} to set the object-position crop */
  images:(string|{src:string;position?:string})[];
  alt?:string;
  /** Desaturate the main photo (sold out) */
  dimmed?:boolean;
  /** Overlay pinned top-right, usually a StockBadge */
  children?:React.ReactNode;
  style?:React.CSSProperties;
}

export interface ProductCardProps{
  image:string;
  /** CSS object-position for the photo crop */
  imagePosition?:string;
  /** Small caps line above the name (Shop grid) */
  category?:string;
  name:string;
  description:string;
  price:string;
  badge?:string;
  badgeSub?:string;
  status?:'limited'|'inStock'|'soldOut';
  /** Button label; defaults by status */
  cta?:string;
  ctaSub?:string;
  onCta?:()=>void;
  onQuickView?:()=>void;
  /** Click on the photo (open the product page) */
  onOpen?:()=>void;
  style?:React.CSSProperties;
}

/** One cart row: thumbnail, name, size note, price, quantity stepper and Remove link. */
export interface CartLineItemProps{
  image:string;
  imagePosition?:string;
  name:string;
  /** Secondary line, e.g. "Size: Medium" */
  meta?:string;
  /** Formatted line price */
  price:string;
  qty?:number;
  /** Omit for a read-only row (order summary) */
  onQty?:(qty:number)=>void;
  onRemove?:()=>void;
  style?:React.CSSProperties;
}

/** Right-hand cart panel over a dark scrim: line items, subtotal, checkout plate. */
export interface CartDrawerProps{
  open?:boolean;
  onClose?:()=>void;
  title?:string;
  items:Omit<CartLineItemProps,'onQty'|'onRemove'|'style'>[];
  /** Formatted subtotal */
  subtotal?:string;
  /** Reassurance line under the button */
  note?:string;
  emptyText?:string;
  cta?:string;
  onCheckout?:()=>void;
  onQty?:(index:number,qty:number)=>void;
  onRemove?:(index:number)=>void;
  /** Position inside the nearest positioned ancestor instead of the viewport (specimens) */
  contained?:boolean;
  style?:React.CSSProperties;
}

/** Customer review: light-weight quote, caps name, copper top rule. */
export interface ReviewCardProps{
  quote:React.ReactNode;
  name:string;
  role?:string;
  /** 1 to 5; shown as "5 / 5" */
  rating?:number;
  /** Tags the card as owner-facing sample content and mutes the quote */
  sample?:boolean;
  style?:React.CSSProperties;
}

/** Icon + uppercase title + body card used for guarantees and education pillars. */
export interface FeatureCardProps{
  /** URL of a forged icon from assets/icons. The .png cutouts are the default (blended with lighten); .svg redraws are an alternate. */
  icon?:string;
  title:string;
  children:React.ReactNode;
  style?:React.CSSProperties;
}

/** One upcoming session or event: stamped date tile, title, place, spots left, and a small copper plate. Stack rows inside a card. */
export interface EventRowProps{
  /** Short weekday, e.g. "Sat" */
  day:string;
  /** Short date, e.g. "Dec 12" */
  date:string;
  time?:string;
  title:string;
  place?:string;
  /** e.g. "4 spots left" */
  spots?:string;
  /** Tags the row as owner-facing sample content */
  sample?:boolean;
  /** soldOut = steel plate; past = no button */
  state?:'upcoming'|'soldOut'|'past';
  cta?:string;
  onCta?:()=>void;
  style?:React.CSSProperties;
}

export interface BookingPickerProps{
  /** price and length are optional: leave price out when the service has no price line */
  service:{name:string;price?:string;length?:string;when?:string};
  /** Weekdays with open times, 0 = Sunday. Default Thu, Fri, Sat. */
  openDays?:number[];
  /** Start hours in the Space's time zone, e.g. 12.5 = 12:30 */
  slots?:number[];
  /** value = hour offset from the Space's zone */
  timeZones?:{value:string;label:string}[];
  onConfirm?:(booking:{date:Date;time:string;name:string;email:string;note:string})=>SubmitResult|Promise<SubmitResult>;
  style?:React.CSSProperties;
}

/** A short statement or owner quote in forged caps (roles: Statement, Quote). */
export interface StatementProps{
  children:React.ReactNode;
  /** Attribution line, e.g. "Name · Role" */
  by?:string;
  size?:'md'|'lg';
  style?:React.CSSProperties;
}

/** The story (role: Story): 2 to 5 light paragraphs beside one photo. */
export interface StorySplitProps{
  paragraphs:string[];
  image?:string;
  alt?:string;
  imagePosition?:string;
  /** Photo on the left */
  flip?:boolean;
  /** Extra content under the paragraphs (a button or link) */
  children?:React.ReactNode;
  style?:React.CSSProperties;
}

/** Figures (role: Stats). 2 to 6 numbers, each with what it counts. */
export interface StatRowProps{
  items:{value:string;label:string;note?:string}[];
  /** row = copper-ruled figures; cards = each figure in a card */
  variant?:'row'|'cards';
  style?:React.CSSProperties;
}

/** Titled steps or points (roles: Steps, FirstVisit, Business). */
export interface StepListProps{
  items:{title:string;body:string}[];
  /** grid = ruled columns with big numerals; thread = numbered vertical thread; list = ruled two-column rows */
  variant?:'grid'|'thread'|'list';
  numbered?:boolean;
  style?:React.CSSProperties;
}

/** One way in (role: Offerings): name, one line, price, length, a Book button. */
export interface OfferCardProps{
  name:string;
  line:string;
  price?:string;
  length?:string;
  when?:string;
  cta?:string;
  onCta?:()=>void;
  /** card for grids; row for the Book page list (stack inside a card) */
  layout?:'card'|'row';
  style?:React.CSSProperties;
}

/** Membership tier (role: Membership): name, price, features, Join button. The featured plan gets a copper edge and lift. */
export interface PlanCardProps{
  name:string;
  price:string;
  /** e.g. "/ month" or "free" */
  per?:string;
  blurb?:string;
  features?:string[];
  /** e.g. "Most chosen" */
  badge?:string;
  featured?:boolean;
  cta?:string;
  onCta?:()=>void;
  sample?:boolean;
  style?:React.CSSProperties;
}

/** Team member (role: People): photo, name, role, one line. */
export interface PersonCardProps{
  name:string;
  role?:string;
  bio?:string;
  photo?:string;
  /** card for grids; row for a list or a single founder */
  layout?:'card'|'row';
  sample?:boolean;
  style?:React.CSSProperties;
}

/** One group or chapter (role: Chapters): name, where it meets, a line, optional photo. */
export interface ChapterCardProps{
  name:string;
  place?:string;
  body?:string;
  image?:string;
  /** Link label, e.g. "See the group" */
  cta?:string;
  onOpen?:()=>void;
  style?:React.CSSProperties;
}

/** Photo gallery (role: Gallery). */
export interface PhotoGridProps{
  items:{image?:string;alt?:string;caption?:string;position?:string}[];
  /** grid = even squares; mosaic = first photo double size */
  variant?:'grid'|'mosaic';
  style?:React.CSSProperties;
}

/** A post, guide or recording (role: Library). */
export interface LibraryCardProps{
  title:string;
  /** e.g. "Guide", "Recording" */
  kind?:string;
  /** e.g. "10 min read" */
  meta?:string;
  image?:string;
  onOpen?:()=>void;
  style?:React.CSSProperties;
}

/** Recording player bar: copper play plate, kind, title, progress, length. */
export interface RecordingPlayerProps{
  title:string;
  kind?:string;
  /** Length, e.g. "42 min" */
  meta?:string;
  /** Audio file URL */
  src?:string;
  style?:React.CSSProperties;
}

/** Where to find us (role: Locations): address, detail rows, areas served, optional photo and button. Rows with an empty value hide. */
export interface LocationPanelProps{
  address:string;
  items?:{label:string;value?:string}[];
  areas?:string;
  image?:string;
  alt?:string;
  cta?:string;
  onCta?:()=>void;
  style?:React.CSSProperties;
}

/** Contact form (role: Contact): name, email, message, optional newsletter opt-in, success message. No sign-in. */
export interface ContactFormProps{
  cta?:string;
  success?:string;
  /** Label of the newsletter opt-in; omit to hide it */
  optIn?:string;
  messageHint?:string;
  onSubmit?:(values:{name:string;email:string;message:string;optIn:boolean;company:string})=>SubmitResult|Promise<SubmitResult>;
  style?:React.CSSProperties;
}

/** Donation card (Give): amount picker, own amount, monthly switch, email, one button. */
export interface GiveFormProps{
  amounts?:number[];
  currency?:string;
  /** Label of the monthly checkbox; empty string hides it */
  monthlyLabel?:string;
  cta?:string;
  success?:string;
  onGive?:(gift:{amount:number;monthly:boolean;email:string})=>SubmitResult|Promise<SubmitResult>;
  style?:React.CSSProperties;
}

/** One door on the Spotlight link-in-bio page: a title, a meta line, and one of three owner-switchable styles. */
export interface SpotlightDoorProps{
  title:string;
  meta?:string;
  /** Optional icon node; defaults to a copper diamond */
  icon?:React.ReactNode;
  variant?:'button'|'card'|'text';
  /** The main action: copper plate (button) or copper edge (card) */
  primary?:boolean;
  onClick?:()=>void;
  /** Address the door opens (renders a link) */
  href?:string;
  style?:React.CSSProperties;
}

// ── TextLink (core/TextLink.jsx)
export function TextLink({children,href='#',onClick,style}: TextLinkProps){
  const [hover,setHover]=React.useState(false);
  return <a href={href} onClick={onClick} onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} style={{fontFamily:'var(--ca-font-body)',fontSize:'var(--ca-fs-body)',color:hover?'var(--ca-copper-200)':'var(--ca-text-accent)',textDecoration:'underline',textDecorationThickness:'1px',textUnderlineOffset:5,transition:'color var(--ca-dur-fast)',...style}}>{children}</a>;
}

// ── Button (core/Button.jsx)
export function Button({children,sublabel,icon,variant='copper',size='md',block=false,disabled=false,type='button',href,external=false,onClick,style}: ButtonProps){
  const [hover,setHover]=React.useState(false);const [press,setPress]=React.useState(false);const [focus,setFocus]=React.useState(false);
  const off=disabled||variant==='disabled';const quiet=variant==='quiet'&&!off;
  const pad=size==='lg'?'18px clamp(20px,5vw,44px)':size==='sm'?'8px 18px':'12px 26px';
  const fs=size==='lg'?'clamp(24px,4.4vw,calc(var(--ca-fs-button) * 1.3))':size==='sm'?'20px':'var(--ca-fs-button)';
  const Tag=(href&&!off?'a':'button') as 'button';
  const linkProps=href&&!off?{href,...(external?{target:'_blank',rel:'noopener noreferrer'}:{})}:{type,disabled:off};
  return <Tag {...(linkProps as React.ButtonHTMLAttributes<HTMLButtonElement>)} onClick={onClick}
    onMouseEnter={()=>setHover(true)} onMouseLeave={()=>{setHover(false);setPress(false);}} onMouseDown={()=>setPress(true)} onMouseUp={()=>setPress(false)}
    onFocus={e=>setFocus((e.target as HTMLElement).matches(':focus-visible'))} onBlur={()=>setFocus(false)}
    style={{display:block?'flex':'inline-flex',width:block?'100%':undefined,boxSizing:'border-box',alignItems:'center',justifyContent:'center',gap:16,padding:pad,minHeight:size==='sm'?44:56,
      textDecoration:'none',fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:fs,lineHeight:1.05,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',
      color:quiet?(hover?'var(--ca-copper-200)':'var(--ca-text-accent)'):off?'var(--ca-text-disabled)':'var(--ca-text-on-copper)',background:quiet?(hover?'var(--ca-border-subtle)':'transparent'):off?'var(--ca-grad-steel)':hover?'var(--ca-grad-copper-hover)':'var(--ca-grad-copper)',
      border:'1px solid '+(quiet?'var(--ca-copper-500)':off?'var(--ca-steel-400)':'var(--ca-copper-200)'),borderRadius:'var(--ca-radius-sm)',
      boxShadow:off||quiet?'none':press?'var(--ca-shadow-button-press)':'var(--ca-shadow-button)',transform:press&&!off?'translateY(1px)':'none',
      outline:focus?'2px solid var(--ca-copper-200)':'none',outlineOffset:3,
      cursor:off?'not-allowed':'pointer',transition:'box-shadow var(--ca-dur-fast) var(--ca-ease-forge),transform var(--ca-dur-fast) var(--ca-ease-forge)',...style}}>
    <span style={{display:'flex',flexDirection:'column',alignItems:'center',gap:2}}>
      <span>{children}</span>
      {sublabel?<span style={{fontSize:'var(--ca-fs-button-sub)',fontWeight:500}}>{sublabel}</span>:null}
    </span>
    {icon?<span style={{display:'inline-flex'}}>{icon}</span>:null}
  </Tag>;
}

// ── StockBadge (core/StockBadge.jsx)
const TONES:Record<string,[string,string,string]>={limited:['var(--ca-status-limited)','var(--ca-copper-600)','color-mix(in srgb,var(--ca-forge-950) 88%,transparent)'],inStock:['var(--ca-status-in-stock)','var(--ca-moss-400)','color-mix(in srgb,var(--ca-moss-700) 90%,transparent)'],soldOut:['var(--ca-cream-400)','var(--ca-steel-400)','color-mix(in srgb,var(--ca-forge-800) 92%,transparent)']};
export function StockBadge({children,sublabel,tone='limited',style}: StockBadgeProps){
  const t=TONES[tone]||TONES.limited;
  return <span data-ca-mode="night" style={{display:'inline-flex',flexDirection:'column',alignItems:'center',padding:'5px 10px',fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-badge)',lineHeight:1.15,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',textAlign:'center',color:t[0],background:t[2],border:'1px solid '+t[1],borderRadius:'var(--ca-radius-sm)',boxShadow:'var(--ca-shadow-badge)',...style}}>
    <span>{children}</span>
    {sublabel?<span style={{fontSize:'var(--ca-fs-badge-sub)',color:'var(--ca-cream-200)'}}>{sublabel}</span>:null}
  </span>;
}

// ── NoticeBar (core/NoticeBar.jsx)
export function NoticeBar({children,warning=true,style}: NoticeBarProps){
  return <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:12,padding:'10px 20px',fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'clamp(20px,3.6vw,var(--ca-fs-h3))',textAlign:'center',lineHeight:1.1,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',color:'var(--ca-text-heading)',textShadow:'var(--ca-text-shadow-forged)',background:'var(--ca-surface-card)',border:'1px solid var(--ca-copper-600)',borderRadius:'var(--ca-radius-md)',...style}}>
    {warning?<span aria-hidden="true" style={{color:'var(--ca-status-warning)',fontFamily:'sans-serif',fontSize:'smaller',textShadow:'none'}}>{'\u26A0\uFE0E'}</span>:null}
    <span>{children}</span>
  </div>;
}

// ── Accordion (core/Accordion.jsx)
export function Accordion({items=[],defaultOpen=0,multiple=false,style}: AccordionProps){
  const [open,setOpen]=React.useState<number[]>(defaultOpen==null||defaultOpen<0?[]:[defaultOpen]);const [hover,setHover]=React.useState(-1);
  const toggle=(i:number)=>setOpen(o=>o.includes(i)?o.filter(x=>x!==i):multiple?[...o,i]:[i]);
  const bar:React.CSSProperties={position:'absolute',background:'var(--ca-copper-400)',transition:'transform var(--ca-dur-base) var(--ca-ease-forge)'};
  return <div style={{borderTop:'1px solid var(--ca-border-subtle)',...style}}>{items.map((it,i)=>{const on=open.includes(i);return <div key={i} style={{borderBottom:'1px solid var(--ca-border-subtle)'}}>
    <button type="button" aria-expanded={on} onClick={()=>toggle(i)} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(-1)} style={{display:'flex',width:'100%',alignItems:'center',justifyContent:'space-between',gap:16,padding:'16px 0',minHeight:60,background:'none',border:0,cursor:'pointer',textAlign:'left',fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'clamp(20px,2.6vw,24px)',lineHeight:'var(--ca-lh-snug)',letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',color:on||hover===i?'var(--ca-text-accent)':'var(--ca-text-heading)',transition:'color var(--ca-dur-fast)'}}>
      <span>{it.title}</span>
      <span aria-hidden="true" style={{position:'relative',flex:'none',width:18,height:18}}><i style={{...bar,left:0,right:0,top:8,height:2}}></i><i style={{...bar,top:0,bottom:0,left:8,width:2,transform:on?'scaleY(0)':'none'}}></i></span>
    </button>
    {on?<div style={{padding:'0 0 22px',maxWidth:'62ch',fontSize:'var(--ca-fs-body)',lineHeight:'var(--ca-lh-body)',color:'var(--ca-text-body)',textWrap:'pretty'}}>{it.body}</div>:null}
  </div>;})}</div>;
}

// ── EmptyState (core/EmptyState.jsx)
export function EmptyState({children,action,style}: EmptyStateProps){
  return <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:'12px 24px',padding:'var(--ca-space-5)',fontSize:'var(--ca-fs-body)',lineHeight:'var(--ca-lh-body)',color:'var(--ca-text-muted)',border:'1px dashed var(--ca-border-input)',borderRadius:'var(--ca-radius-lg)',...style}}><span>{children}</span>{action}</div>;
}

// ── Field (forms/Field.jsx)
export function Field({label,hint,error,multiline=false,rows=4,type='text',value,defaultValue,onChange,placeholder,name,required=false,disabled=false,style}: FieldProps){
  const [focus,setFocus]=React.useState(false);const id=React.useId();
  const Tag=multiline?'textarea':'input';
  return <div style={{display:'flex',flexDirection:'column',gap:6,minWidth:0,...style}}>
    {label?<label htmlFor={id} style={{fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-label)',letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',color:'var(--ca-cream-300)'}}>{label}{required?<span style={{color:'var(--ca-text-accent)'}}> *</span>:null}</label>:null}
    <Tag id={id} name={name} type={multiline?undefined:type} rows={multiline?rows:undefined} value={value} defaultValue={defaultValue} placeholder={placeholder} required={required} disabled={disabled} aria-invalid={!!error} onChange={e=>onChange?.(e.target.value)} onFocus={()=>setFocus(true)} onBlur={()=>setFocus(false)} style={{boxSizing:'border-box',width:'100%',minHeight:52,padding:'12px 14px',fontFamily:'var(--ca-font-body)',fontSize:'var(--ca-fs-body)',lineHeight:1.3,color:'var(--ca-text-heading)',background:'var(--ca-surface-inset)',border:'1px solid '+(error?'var(--ca-status-error)':focus?'var(--ca-border-strong)':'var(--ca-border-input)'),borderRadius:'var(--ca-radius-sm)',boxShadow:focus?'var(--ca-shadow-focus)':'var(--ca-shadow-inset)',outline:'none',opacity:disabled?.5:1,transition:'border var(--ca-dur-fast),box-shadow var(--ca-dur-fast)',resize:multiline?'vertical':undefined}}/>
    {error||hint?<span style={{fontSize:'var(--ca-fs-small)',color:error?'var(--ca-status-error)':'var(--ca-text-muted)'}}>{error||hint}</span>:null}
  </div>;
}

// ── Select (forms/Select.jsx)
export function Select({label,hint,error,options=[],value,defaultValue,onChange,placeholder,name,required=false,disabled=false,style}: SelectProps){
  const [focus,setFocus]=React.useState(false);const id=React.useId();
  return <div style={{display:'flex',flexDirection:'column',gap:6,minWidth:0,...style}}>
    {label?<label htmlFor={id} style={{fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-label)',letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',color:'var(--ca-cream-300)'}}>{label}{required?<span style={{color:'var(--ca-text-accent)'}}> *</span>:null}</label>:null}
    <div style={{position:'relative'}}>
      <SelectControl id={id} name={name} value={value} defaultValue={value===undefined?(defaultValue!==undefined?defaultValue:placeholder?'':undefined):undefined} required={required} disabled={disabled} onChange={e=>onChange?.(e.target.value)} onFocus={()=>setFocus(true)} onBlur={()=>setFocus(false)} style={{boxSizing:'border-box',width:'100%',minHeight:52,padding:'12px 14px',fontFamily:'var(--ca-font-body)',fontSize:'var(--ca-fs-body)',lineHeight:1.3,color:'var(--ca-text-heading)',background:'var(--ca-surface-inset)',border:'1px solid '+(error?'var(--ca-status-error)':focus?'var(--ca-border-strong)':'var(--ca-border-input)'),borderRadius:'var(--ca-radius-sm)',boxShadow:focus?'var(--ca-shadow-focus)':'var(--ca-shadow-inset)',outline:'none',opacity:disabled?.5:1,transition:'border var(--ca-dur-fast),box-shadow var(--ca-dur-fast)',paddingRight:44,appearance:'none',WebkitAppearance:'none',cursor:'pointer'}}>
        {placeholder?<option value="" disabled>{placeholder}</option>:null}
        {options.map(o=>{const v=typeof o==='string'?o:o.value,l=typeof o==='string'?o:o.label;return <option key={v} value={v}>{l}</option>;})}
      </SelectControl>
    </div>
    {error||hint?<span style={{fontSize:'var(--ca-fs-small)',color:error?'var(--ca-status-error)':'var(--ca-text-muted)'}}>{error||hint}</span>:null}
  </div>;
}

// ── Checkbox (forms/Checkbox.jsx)
export function Checkbox({children,checked,defaultChecked=false,onChange,name,disabled=false,style}: CheckboxProps){
  const [inner,setInner]=React.useState(defaultChecked);const [focus,setFocus]=React.useState(false);
  const on=checked===undefined?inner:checked;
  return <label style={{display:'flex',alignItems:'center',gap:12,minHeight:44,cursor:disabled?'not-allowed':'pointer',opacity:disabled?.5:1,fontSize:'var(--ca-fs-body)',lineHeight:1.25,color:'var(--ca-text-body)',...style}}>
    <span style={{position:'relative',flex:'none',width:24,height:24,boxSizing:'border-box',borderRadius:'var(--ca-radius-xs)',border:'1px solid '+(on?'var(--ca-copper-200)':focus?'var(--ca-border-strong)':'var(--ca-border-input)'),background:on?'var(--ca-grad-copper)':'var(--ca-surface-inset)',boxShadow:focus?'var(--ca-shadow-focus)':on?'none':'var(--ca-shadow-inset)',transition:'box-shadow var(--ca-dur-fast)'}}>
      <Input type="checkbox" name={name} checked={on} disabled={disabled} onChange={e=>{setInner(e.target.checked);onChange?.(e.target.checked);}} onFocus={e=>setFocus((e.target as HTMLElement).matches(':focus-visible'))} onBlur={()=>setFocus(false)} style={{position:'absolute',inset:0,width:'100%',height:'100%',minHeight:0,padding:0,margin:0,opacity:0,cursor:'inherit'}}/>
      {on?<span aria-hidden="true" style={{position:'absolute',left:7,top:2,width:6,height:12,borderRight:'3px solid var(--ca-text-on-copper)',borderBottom:'3px solid var(--ca-text-on-copper)',transform:'rotate(45deg)'}}></span>:null}
    </span>
    <span>{children}</span>
  </label>;
}

// ── NewsletterSignup (forms/NewsletterSignup.jsx)
export function NewsletterSignup({title='Get the Restock Call',blurb,placeholder='you@email.com',cta='Sign Me Up',success='You are on the list. Watch for Friday.',onSubmit,style}: NewsletterSignupProps){
  const [email,setEmail]=React.useState('');const [done,setDone]=React.useState(false);const [err,setErr]=React.useState('');const [busy,setBusy]=React.useState(false);const [company,setCompany]=React.useState('');
  const submit=async(e:React.FormEvent)=>{e.preventDefault();if(busy)return;if(!/.+@.+\..+/.test(email)){setErr('Enter a valid email');return;}setErr('');if(onSubmit){setBusy(true);const bad=await settle(onSubmit(email,company));setBusy(false);if(bad){setErr(bad);return;}}setDone(true);};
  return <div style={{display:'flex',flexDirection:'column',gap:10,minWidth:0,...style}}>
    {title?<div style={{fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-card-title)',lineHeight:'var(--ca-lh-tight)',letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-heading)'}}>{title}</div>:null}
    {blurb?<div style={{fontSize:'var(--ca-fs-small)',lineHeight:'var(--ca-lh-body)',color:'var(--ca-text-body)',textWrap:'pretty'}}>{blurb}</div>:null}
    {done?<div role="status" style={{padding:'12px 14px',fontSize:'var(--ca-fs-body)',color:'var(--ca-status-in-stock)',background:'var(--ca-moss-700)',border:'1px solid var(--ca-moss-400)',borderRadius:'var(--ca-radius-sm)'}}>{success}</div>
    :<form noValidate onSubmit={submit} style={{position:'relative',display:'flex',flexWrap:'wrap',alignItems:'flex-start',gap:12,margin:0}}>
      <Field type="email" name="email" placeholder={placeholder} value={email} onChange={setEmail} error={err} style={{flex:'1 1 200px'}}/>
      <label aria-hidden="true" style={HONEYPOT}>Company<Input tabIndex={-1} autoComplete="off" name="company" value={company} onChange={e=>setCompany(e.target.value)}/></label>
      <Button type="submit" size="sm" disabled={busy} style={{minHeight:52,flex:'0 0 auto'}}>{cta}</Button>
    </form>}
  </div>;
}

// ── Hero (layout/Hero.jsx)
export function Hero({title,lede,ledeCaps=false,texture,sparks,embers=false,children,media,mediaWidth=400,style}: HeroProps){
  const kit=useKitSection('hero');
  return <section data-ca-mode="night" {...kit} style={{position:'relative',overflow:'hidden',paddingTop:'clamp(64px,11vw,120px)',paddingBottom:'clamp(48px,9vw,96px)',paddingLeft:'var(--ca-page-inset)',paddingRight:'var(--ca-page-inset)',background:'var(--ca-forge-950)',...style}}>
    {texture?<div style={{position:'absolute',inset:0,backgroundImage:'url('+texture+')',backgroundSize:'cover',backgroundPosition:'center',opacity:.9}}></div>:null}
    <div style={{position:'absolute',inset:0,background:'var(--ca-grad-hero-scrim)'}}></div>
    {sparks?<div style={{position:'absolute',top:0,right:0,bottom:0,width:'22%',backgroundImage:'url('+sparks+')',backgroundSize:'cover',backgroundPosition:'right bottom',mixBlendMode:'lighten',WebkitMaskImage:'linear-gradient(90deg,transparent,black 70%)',maskImage:'linear-gradient(90deg,transparent,black 70%)'}}></div>:null}
    {embers?<div style={{position:'absolute',inset:0,background:'var(--ca-grad-ember-glow)'}}></div>:null}
    <div data-el-root style={{position:'relative',display:'flex',flexWrap:'wrap',alignItems:'center',gap:'40px 56px'}}><div data-el-group style={{flex:'1 1 420px',minWidth:0,maxWidth:'var(--ca-page-max)'}}>
      <h1 data-el="title" style={{margin:0,fontFamily:'var(--ca-font-display)',fontWeight:700,fontSize:'clamp(40px,6.4vw,var(--ca-fs-hero))',lineHeight:'var(--ca-lh-tight)',letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-heading)',textShadow:'var(--ca-text-shadow-forged)',textWrap:'balance'}}>{title}</h1>
      {lede?<p data-el="lede" style={ledeCaps?{margin:'20px 0 0',fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'clamp(22px,3.2vw,var(--ca-fs-lede-caps))',lineHeight:1.28,letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-body)',textShadow:'var(--ca-text-shadow-forged)',textWrap:'pretty'}:{margin:'18px 0 0',fontWeight:300,fontSize:'clamp(20px,2.6vw,var(--ca-fs-lede))',lineHeight:1.3,color:'var(--ca-text-body)',textShadow:'var(--ca-text-shadow-forged)'}}>{lede}</p>:null}
      {children?<div data-el="actions" style={{marginTop:'var(--ca-space-6)',display:'flex',gap:'var(--ca-space-4)',flexWrap:'wrap'}}>{children}</div>:null}
    </div>{media?<div data-el="media" style={{flex:'0 1 '+mediaWidth+'px',minWidth:0}}>{media}</div>:null}</div>
  </section>;
}

// ── Section (layout/Section.jsx)
export function Section({id,label,title,aside,tone='plain',inset='var(--ca-page-inset)',children,style}: SectionProps){
  const sunk=tone==='sunken';const line=sunk?'1px solid var(--ca-border-subtle)':undefined;
  const kit=useKitSection(id,label,title);
  return <section id={id} {...kit} data-el-root={kit['data-theme-section']?'':undefined} style={{paddingTop:'var(--ca-sp-section)',paddingBottom:'var(--ca-sp-section)',paddingLeft:inset,paddingRight:inset,background:sunk?'var(--ca-surface-inset)':undefined,borderTop:line,borderBottom:line,...style}}>
    {label||title||aside?<div data-el="heading" style={{display:'flex',flexWrap:'wrap',alignItems:'flex-end',justifyContent:'space-between',gap:'10px 24px',marginBottom:'var(--ca-space-6)'}}>
      <div style={{minWidth:0}}>
        {label?<div style={{display:'flex',alignItems:'center',gap:12,marginBottom:title?10:0}}><i style={{flex:'none',width:28,height:2,background:'var(--ca-copper-500)'}}></i><span style={{fontFamily:'var(--ca-font-display)',fontWeight:500,textTransform:'uppercase',fontSize:'var(--ca-fs-label)',letterSpacing:'.14em',color:'var(--ca-text-accent)'}}>{label}</span></div>:null}
        {title?<h2 style={{margin:0,fontFamily:'var(--ca-font-display)',fontWeight:700,fontSize:'clamp(32px,4.4vw,48px)',lineHeight:'var(--ca-lh-tight)',letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-heading)',textShadow:'var(--ca-text-shadow-forged)',textWrap:'balance'}}>{title}</h2>:null}
      </div>
      {aside}
    </div>:null}
    {children}
  </section>;
}

// ── Closer (layout/Closer.jsx)
export function Closer({line,primary,onPrimary,primaryHref,secondary,onSecondary,secondaryHref,icon,inset='var(--ca-page-inset)',style}: CloserProps){
  const kit=useKitSection('closer');
  return <section data-ca-mode="night" {...kit} style={{position:'relative',overflow:'hidden',paddingTop:'clamp(56px,8vw,112px)',paddingBottom:'clamp(56px,8vw,112px)',paddingLeft:inset,paddingRight:inset,background:'var(--ca-forge-950)',borderTop:'1px solid var(--ca-copper-600)',textAlign:'center',...style}}>
    <div style={{position:'absolute',inset:0,background:'var(--ca-grad-ember-glow)'}}></div>
    <div data-el-root style={{position:'relative',display:'flex',flexDirection:'column',alignItems:'center',gap:'var(--ca-space-6)'}}>
      <h2 data-el="line" style={{margin:0,maxWidth:'20ch',fontFamily:'var(--ca-font-display)',fontWeight:700,fontSize:'clamp(34px,5vw,60px)',lineHeight:'var(--ca-lh-tight)',letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-heading)',textShadow:'var(--ca-text-shadow-forged)',textWrap:'balance'}}>{line}</h2>
      <div data-el="actions" style={{display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'center',gap:'16px 28px'}}>
        {primary?<Button size="lg" icon={icon} href={primaryHref} onClick={onPrimary}>{primary}</Button>:null}
        {secondary?<TextLink href={secondaryHref??'#'} onClick={e=>{if(onSecondary){e.preventDefault();onSecondary();}}}>{secondary}</TextLink>:null}
      </div>
    </div>
  </section>;
}

// ── SiteHeader (layout/SiteHeader.jsx)
export function SiteHeader({brand='Conscious Copper Armory',logo,links=[],active,onNavigate,hrefFor,homeHref,ctaHref,cartCount,onCart,cta,onCta,gutter='var(--ca-page-inset)',variant='bar',collapseAt=860,style}: SiteHeaderProps){
  const [hover,setHover]=React.useState<string|null>(null);const [open,setOpen]=React.useState(false);
  const pill=variant==='pill';const padX=pill?'20px':gutter;const scope=React.useId().replace(/[^a-zA-Z0-9]/g,'');
  // Collapse by media query, not by measuring: the server render and a phone agree before any script runs.
  const mq=`@media(max-width:${collapseAt}px){[data-ca-hdr="${scope}"] .ca-wide{display:none!important}}@media(min-width:${collapseAt+1}px){[data-ca-hdr="${scope}"] .ca-narrow{display:none!important}}[data-ca-hdr="${scope}"] .ca-brand{font-size:clamp(17px,2.4vw,calc(var(--ca-fs-nav) * 1.15))}@media(max-width:${collapseAt}px){[data-ca-hdr="${scope}"] .ca-brand{white-space:normal!important;max-width:190px}[data-ca-hdr="${scope}"] .ca-brand img{height:34px!important}}`;
  const nav=(l:string,e:React.MouseEvent)=>{setOpen(false);if(onNavigate){e.preventDefault();onNavigate(l);}};
  const to=(l:string)=>hrefFor?hrefFor(l):'#';
  const item:React.CSSProperties={fontFamily:'var(--ca-font-display)',fontWeight:500,whiteSpace:'nowrap',letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',textDecoration:'none',textShadow:'var(--ca-text-shadow-forged)',transition:'color var(--ca-dur-fast)',background:'none',border:0,cursor:'pointer'};
  const col=(k:string)=>k===active||k===hover?'var(--ca-text-accent)':'var(--ca-text-body)';
  const hov=(k:string)=>({onMouseEnter:()=>setHover(k),onMouseLeave:()=>setHover(null)});
  const cart=(cls:string)=>onCart?<button type="button" className={cls} onClick={onCart} {...hov('__cart')} style={{...item,padding:'0 0 4px',fontSize:'clamp(16px,2.1vw,var(--ca-fs-nav))',color:col('__cart'),borderBottom:'2px solid transparent',minHeight:44}}>Cart{cartCount?' ('+cartCount+')':''}</button>:null;
  return <header data-ca-hdr={scope} style={{background:'var(--ca-bg-header)',position:'relative',zIndex:2,...(pill?{margin:'12px '+gutter+' 0',border:'1px solid var(--ca-copper-500)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)'}:{borderBottom:'1px solid var(--ca-copper-500)',boxShadow:'var(--ca-shadow-header-rule)'}),...style}}>
    <style>{mq}</style>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'8px 24px',padding:(pill?'12px ':'clamp(12px,2vw,18px) ')+padX}}>
      <a href={homeHref??(links[0]?to(links[0]):'/')} onClick={e=>{if(links[0])nav(links[0],e);}} className="ca-brand" style={{display:'flex',alignItems:'center',gap:12,textDecoration:'none',fontFamily:'var(--ca-font-display)',fontWeight:500,lineHeight:1.08,whiteSpace:'nowrap',letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-body)',textShadow:'var(--ca-text-shadow-forged)'}}>
        {logo?<img src={logo} alt="" style={{height:40,display:'block'}}/>:null}<span>{brand}</span>
      </a>
      <div className="ca-narrow" style={{display:'flex',alignItems:'center',gap:20}}>{cart('')}<button type="button" aria-expanded={open} onClick={()=>setOpen(!open)} style={{...item,padding:0,fontSize:'var(--ca-fs-control)',minHeight:44,color:open?'var(--ca-text-accent)':'var(--ca-text-body)'}}>{open?'Close':'Menu'}</button></div>
      <nav className="ca-wide" style={{display:'flex',alignItems:'center',gap:'8px clamp(16px,2.6vw,32px)'}}>
        {links.map(l=><a key={l} href={to(l)} aria-current={l===active?'page':undefined} onClick={e=>nav(l,e)} {...hov(l)} style={{...item,fontSize:'clamp(16px,2.1vw,var(--ca-fs-nav))',paddingBottom:4,color:col(l),borderBottom:'2px solid '+(l===active?'var(--ca-copper-400)':'transparent')}}>{l}</a>)}
        {cart('')}
        {cta?<Button size="sm" href={ctaHref} onClick={onCta}>{cta}</Button>:null}
      </nav>
    </div>
    {open?<nav className="ca-narrow" style={{display:'flex',flexDirection:'column',padding:'0 '+padX+' 16px'}}>
      {links.map(l=><a key={l} href={to(l)} aria-current={l===active?'page':undefined} onClick={e=>nav(l,e)} style={{...item,display:'flex',alignItems:'center',minHeight:52,fontSize:'var(--ca-fs-tab)',color:l===active?'var(--ca-text-accent)':'var(--ca-text-body)',borderTop:'1px solid var(--ca-border-subtle)'}}>{l}</a>)}
      {cta?<Button block size="sm" href={ctaHref} onClick={()=>{setOpen(false);onCta?.();}} style={{marginTop:8}}>{cta}</Button>:null}
    </nav>:null}
  </header>;
}

// ── SiteFooter (layout/SiteFooter.jsx)
export function SiteFooter({brand='Conscious Copper Armory',logo,tagline,columns=[],onNavigate,hrefFor,note,children,gutter='var(--ca-page-inset)',variant='full',style}: SiteFooterProps){
  const [hover,setHover]=React.useState<string|null>(null);
  const mark=<div style={{display:'flex',alignItems:'center',gap:12,fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-tab)',lineHeight:1.08,letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-heading)'}}>{logo?<img src={logo} alt="" style={{height:40}}/>:null}<span>{brand}</span></div>;
  if(variant==='minimal')return <footer style={{display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:'12px 32px',background:'var(--ca-bg-footer)',borderTop:'1px solid var(--ca-copper-600)',padding:'var(--ca-space-5) '+gutter,...style}}>{mark}{note?<div style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{note}</div>:null}</footer>;
  return <footer style={{background:'var(--ca-bg-footer)',borderTop:'1px solid var(--ca-copper-600)',padding:'var(--ca-space-8) '+gutter+' var(--ca-space-6)',...style}}>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,220px),1fr))',gap:'var(--ca-space-7) var(--ca-space-8)',alignItems:'start'}}>
      <div style={{display:'flex',flexDirection:'column',gap:14}}>{mark}
        {tagline?<div style={{maxWidth:'34ch',fontSize:'var(--ca-fs-small)',lineHeight:'var(--ca-lh-body)',color:'var(--ca-text-body)',textWrap:'pretty'}}>{tagline}</div>:null}
      </div>
      {columns.map(c=><nav key={c.title} style={{display:'flex',flexDirection:'column',gap:4}}>
        <div style={{marginBottom:6,fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-label)',letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',color:'var(--ca-text-accent)'}}>{c.title}</div>
        {c.links.map(l=><a key={l} href={hrefFor?hrefFor(l):'#'} onClick={e=>{if(onNavigate){e.preventDefault();onNavigate(l);}}} onMouseEnter={()=>setHover(l)} onMouseLeave={()=>setHover(null)} style={{display:'flex',alignItems:'center',minHeight:36,fontSize:'var(--ca-fs-control)',textDecoration:'none',color:hover===l?'var(--ca-copper-200)':'var(--ca-text-body)',transition:'color var(--ca-dur-fast)'}}>{l}</a>)}
      </nav>)}
      {children?<div style={{minWidth:0}}>{children}</div>:null}
    </div>
    {note?<div style={{marginTop:'var(--ca-space-7)',paddingTop:'var(--ca-space-4)',borderTop:'1px solid var(--ca-border-subtle)',fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{note}</div>:null}
  </footer>;
}

// ── ProductGallery (commerce/ProductGallery.jsx)
export function ProductGallery({images=[],alt='',dimmed=false,children,style}: ProductGalleryProps){
  const [i,setI]=React.useState(0);
  const norm=images.map(x=>typeof x==='string'?{src:x}:x);const cur=norm[Math.min(i,norm.length-1)]||{};
  return <div style={{display:'flex',flexDirection:'column',gap:'var(--ca-space-3)',minWidth:0,...style}}>
    <div style={{position:'relative',aspectRatio:'1 / 1.05',borderRadius:'var(--ca-radius-md)',overflow:'hidden',background:'var(--ca-forge-950)',border:'1px solid var(--ca-border-subtle)',boxShadow:'var(--ca-shadow-card)'}}>
      {cur.src?<img src={cur.src} alt={alt} style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:cur.position||'center',display:'block',filter:dimmed?'saturate(.75) brightness(.85)':'none'}}/>:<div style={{display:'flex',alignItems:'center',justifyContent:'center',width:'100%',height:'100%',fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-label)',letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',color:'var(--ca-text-muted)'}}>Photo to come</div>}
      {children?<div style={{position:'absolute',top:12,right:12}}>{children}</div>:null}
    </div>
    {norm.length>1?<div style={{display:'flex',gap:'var(--ca-space-3)',flexWrap:'wrap'}}>{norm.map((m,k)=><button key={k} type="button" aria-label={'Photo '+(k+1)} aria-pressed={k===i} onClick={()=>setI(k)} style={{width:76,height:76,padding:0,borderRadius:'var(--ca-radius-sm)',overflow:'hidden',background:'var(--ca-forge-950)',border:'1px solid '+(k===i?'var(--ca-copper-300)':'var(--ca-border-subtle)'),boxShadow:k===i?'0 0 0 2px color-mix(in srgb,var(--ca-text-accent) 28%,transparent)':'none',opacity:k===i?1:.7,cursor:'pointer',transition:'opacity var(--ca-dur-fast)'}}><img src={m.src} alt="" style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:m.position||'center',display:'block'}}/></button>)}</div>:null}
  </div>;
}

// ── ProductCard (commerce/ProductCard.jsx)
export function ProductCard({category,image,imagePosition='center',name,description,price,badge,badgeSub,status='limited',cta,ctaSub,onCta,onQuickView,onOpen,style}: ProductCardProps){
  const [hover,setHover]=React.useState(false);
  const sold=status==='soldOut';
  return <article onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} style={{display:'flex',flexDirection:'column',padding:'var(--ca-space-3)',background:'var(--ca-surface-card)',border:'1px solid '+(hover?'var(--ca-copper-600)':'var(--ca-border-subtle)'),borderRadius:'var(--ca-radius-lg)',boxShadow:hover?'var(--ca-shadow-lift)':'var(--ca-shadow-card)',transform:hover?'translateY(-2px)':'none',transition:'border var(--ca-dur-base) var(--ca-ease-forge),transform var(--ca-dur-base) var(--ca-ease-forge),box-shadow var(--ca-dur-base) var(--ca-ease-forge)',...style}}>
    <div onClick={onOpen} style={{position:'relative',aspectRatio:'1 / 1.05',borderRadius:'var(--ca-radius-md)',overflow:'hidden',background:'var(--ca-forge-950)',cursor:onOpen?'pointer':undefined}}>
      {image?<img src={image} alt={name} style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:imagePosition,display:'block',filter:sold?'saturate(.75) brightness(.85)':'none'}}/>:<div style={{display:'flex',alignItems:'center',justifyContent:'center',width:'100%',height:'100%',fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-label)',letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',color:'var(--ca-text-muted)'}}>Photo to come</div>}
      {badge?<StockBadge tone={status} sublabel={badgeSub} style={{position:'absolute',top:10,right:10}}>{badge}</StockBadge>:null}
    </div>
    <div style={{display:'flex',flexDirection:'column',flex:1,padding:'var(--ca-space-5) var(--ca-space-3) var(--ca-space-2)'}}>
      {category?<div style={{marginBottom:4,fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-label)',letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',color:'var(--ca-text-accent)'}}>{category}</div>:null}
      <h3 style={{margin:0,fontFamily:'var(--ca-font-body)',fontWeight:700,fontSize:'var(--ca-fs-card-title)',lineHeight:'var(--ca-lh-snug)',color:'var(--ca-text-heading)'}}>{name}</h3>
      <p style={{margin:'4px 0 0',fontSize:'var(--ca-fs-body)',lineHeight:1.3,color:'var(--ca-text-body)',flex:1}}>{description}</p>
      <div style={{margin:'12px 0 16px',fontFamily:'var(--ca-font-body)',fontWeight:700,fontSize:'var(--ca-fs-price)',color:'var(--ca-text-heading)'}}>{price}</div>
      <Button block disabled={sold} sublabel={ctaSub} onClick={onCta}>{cta||(sold?'Get Notified':'Buy Now')}</Button>
      <div style={{textAlign:'center',marginTop:'var(--ca-space-5)'}}><TextLink onClick={e=>{e.preventDefault();onQuickView?.();}}>Quick View</TextLink></div>
    </div>
  </article>;
}

// ── CartLineItem (commerce/CartLineItem.jsx)
export function CartLineItem({image,imagePosition='center',name,meta,price,qty=1,onQty,onRemove,style}: CartLineItemProps){
  const step={width:44,height:44,padding:0,fontFamily:'var(--ca-font-display)',fontSize:'var(--ca-fs-tab)',lineHeight:1,color:'var(--ca-text-heading)',background:'none',border:0,cursor:'pointer'};
  return <div style={{display:'flex',gap:'var(--ca-space-4)',padding:'var(--ca-space-4) 0',borderBottom:'1px solid var(--ca-border-subtle)',...style}}>
    {image?<img src={image} alt="" style={{flex:'none',width:84,height:88,objectFit:'cover',objectPosition:imagePosition,borderRadius:'var(--ca-radius-sm)',background:'var(--ca-surface-inset)'}}/>:<div style={{flex:'none',width:84,height:88,borderRadius:'var(--ca-radius-sm)',background:'var(--ca-surface-inset)',border:'1px solid var(--ca-border-subtle)',boxSizing:'border-box'}}></div>}
    <div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:4}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',gap:12}}>
        <div style={{fontWeight:700,fontSize:'var(--ca-fs-body)',lineHeight:'var(--ca-lh-snug)',color:'var(--ca-text-heading)'}}>{name}</div>
        <div style={{fontWeight:700,fontSize:'var(--ca-fs-body)',color:'var(--ca-text-heading)',whiteSpace:'nowrap'}}>{price}</div>
      </div>
      {meta?<div style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{meta}</div>:null}
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,marginTop:'auto',paddingTop:6}}>
        {onQty?<div style={{display:'inline-flex',alignItems:'center',background:'var(--ca-surface-inset)',border:'1px solid var(--ca-border-input)',borderRadius:'var(--ca-radius-sm)'}}>
          <button type="button" aria-label="One fewer" onClick={()=>onQty(Math.max(1,qty-1))} style={step}>−</button>
          <span style={{minWidth:24,textAlign:'center',fontWeight:700,fontSize:'var(--ca-fs-body)',color:'var(--ca-text-heading)'}}>{qty}</span>
          <button type="button" aria-label="One more" onClick={()=>onQty(qty+1)} style={step}>+</button>
        </div>:<span style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>Qty {qty}</span>}
        {onRemove?<TextLink onClick={e=>{e.preventDefault();onRemove();}} style={{fontSize:'var(--ca-fs-small)'}}>Remove</TextLink>:null}
      </div>
    </div>
  </div>;
}

// ── CartDrawer (commerce/CartDrawer.jsx)
export function CartDrawer({open=false,onClose,title='Your Hardware',items=[],subtotal,note='Lifetime exchange, polish and repair on every piece.',emptyText='Nothing claimed yet. The Armory is open.',cta='Checkout',onCheckout,onQty,onRemove,contained=false,style}: CartDrawerProps){
  const pos=contained?'absolute':'fixed';
  return <div aria-hidden={!open} style={{position:pos,inset:0,zIndex:50,overflow:'hidden',pointerEvents:open?'auto':'none'}}>
    <div onClick={onClose} style={{position:'absolute',inset:0,background:'var(--ca-bg-scrim)',opacity:open?1:0,transition:'opacity var(--ca-dur-base) var(--ca-ease-forge)'}}></div>
    <aside role="dialog" aria-label={title} style={{position:'absolute',top:0,right:0,bottom:0,width:'min(440px,100%)',boxSizing:'border-box',display:'flex',flexDirection:'column',background:'var(--ca-surface-card)',borderLeft:'1px solid var(--ca-copper-600)',boxShadow:open?'var(--ca-shadow-drawer)':'none',transform:open?'none':'translateX(100%)',visibility:open?'visible':'hidden',transition:'transform var(--ca-dur-base) var(--ca-ease-forge),visibility var(--ca-dur-base)',...style}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:16,padding:'20px 24px',borderBottom:'1px solid var(--ca-border-subtle)'}}>
        <div style={{fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-h3)',lineHeight:1,letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-heading)'}}>{title}</div>
        <TextLink onClick={e=>{e.preventDefault();onClose?.();}}>Close</TextLink>
      </div>
      <div style={{flex:1,overflowY:'auto',padding:'0 24px'}}>
        {items.length?items.map((it,i)=><CartLineItem key={i} {...it} onQty={onQty?q=>onQty(i,q):undefined} onRemove={onRemove?()=>onRemove(i):undefined}/>)
        :<p style={{margin:'32px 0',fontSize:'var(--ca-fs-body)',color:'var(--ca-text-muted)'}}>{emptyText}</p>}
      </div>
      {items.length?<div style={{padding:'20px 24px 24px',borderTop:'1px solid var(--ca-border-subtle)',background:'var(--ca-forge-850)'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',marginBottom:16,fontWeight:700,fontSize:'var(--ca-fs-price)',color:'var(--ca-text-heading)'}}><span style={{fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-badge)',letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',color:'var(--ca-text-body)'}}>Subtotal</span><span>{subtotal}</span></div>
        <Button block onClick={onCheckout}>{cta}</Button>
        {note?<div style={{marginTop:14,textAlign:'center',fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{note}</div>:null}
      </div>:null}
    </aside>
  </div>;
}

// ── ReviewCard (commerce/ReviewCard.jsx)
export function ReviewCard({quote,name,role,rating,sample=false,style}: ReviewCardProps){
  return <figure style={{margin:0,display:'flex',flexDirection:'column',gap:16,padding:'var(--ca-card-pad-lg)',background:'var(--ca-surface-card)',border:'1px solid var(--ca-border-subtle)',borderTop:'2px solid var(--ca-copper-500)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',...style}}>
    {rating?<div aria-label={rating+' out of 5'} style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-label)',color:'var(--ca-text-accent)'}}>{rating} / 5</div>:null}
    <blockquote style={{margin:0,flex:1,fontWeight:300,fontSize:'clamp(20px,2.2vw,26px)',lineHeight:1.32,color:sample?'var(--ca-text-muted)':'var(--ca-text-heading)',textWrap:'pretty'}}>{quote}</blockquote>
    <figcaption style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:10}}><span style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-control)',color:'var(--ca-text-accent)'}}>{name}</span>{role?<span style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{role}</span>:null}{sample?<span style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-badge-sub)',padding:'2px 8px',color:'var(--ca-text-muted)',border:'1px solid var(--ca-steel-400)',borderRadius:'var(--ca-radius-xs)'}}>Sample</span>:null}</figcaption>
  </figure>;
}

// ── FeatureCard (commerce/FeatureCard.jsx)
export function FeatureCard({icon,title,children,style}: FeatureCardProps){
  const raster=!!icon&&/\.(png|jpe?g|webp)$/i.test(icon);
  const m='radial-gradient(closest-side,black 78%,transparent)';
  return <article style={{display:'flex',flexDirection:'column',padding:'var(--ca-space-5) var(--ca-card-pad-lg) var(--ca-space-6)',background:'var(--ca-surface-card)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',...style}}>
    {icon?<div style={{display:'flex',alignItems:'center',justifyContent:'center',height:raster?220:180,marginBottom:'var(--ca-space-5)'}}><img src={icon} alt="" style={raster?{maxWidth:'100%',maxHeight:'100%',mixBlendMode:'lighten',WebkitMaskImage:m,maskImage:m}:{height:'100%',filter:'drop-shadow(0 6px 10px color-mix(in srgb,var(--ca-forge-950) 60%,transparent))'}}/></div>:null}
    <h3 style={{margin:0,fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'var(--ca-fs-h3)',lineHeight:'var(--ca-lh-tight)',letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-body)'}}>{title}</h3>
    <div style={{margin:'8px 0 0',fontSize:'var(--ca-fs-body)',lineHeight:'var(--ca-lh-body)',color:'var(--ca-text-body)',textWrap:'pretty'}}>{children}</div>
  </article>;
}

// ── EventRow (booking/EventRow.jsx)
export function EventRow({day,date,time,title,place,spots,sample=false,cta='Save a Spot',onCta,state='upcoming',style}: EventRowProps){
  const [hover,setHover]=React.useState(false);
  return <div onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'12px 24px',padding:'16px var(--ca-card-pad-lg)',background:hover?'var(--ca-surface-raised)':'transparent',borderTop:'1px solid var(--ca-border-subtle)',transition:'background var(--ca-dur-fast)',...style}}>
    <div style={{flex:'0 0 104px',padding:'8px 6px',textAlign:'center',background:'var(--ca-surface-inset)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-sm)'}}>
      <div style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-micro)',color:'var(--ca-text-accent)'}}>{day}</div>
      <div style={{fontFamily:'var(--ca-font-display)',fontWeight:700,fontSize:'var(--ca-fs-nav)',lineHeight:1.1,textTransform:'uppercase',color:'var(--ca-text-heading)'}}>{date}</div>
      <div style={{fontSize:'var(--ca-fs-micro)',color:'var(--ca-text-muted)'}}>{time}</div>
    </div>
    <div style={{flex:'1 1 220px',minWidth:0}}>
      <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:10,fontWeight:700,fontSize:'var(--ca-fs-card-title)',lineHeight:'var(--ca-lh-snug)',color:'var(--ca-text-heading)'}}><span>{title}</span>{sample?<span style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-badge-sub)',padding:'2px 8px',color:'var(--ca-text-muted)',border:'1px solid var(--ca-steel-400)',borderRadius:'var(--ca-radius-xs)'}}>Sample</span>:null}</div>
      {place?<div style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{place}</div>:null}
    </div>
    {spots?<div style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-small)',color:'var(--ca-status-limited)'}}>{spots}</div>:null}
    {state==='past'?<span style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>Past</span>:<Button size="sm" disabled={state==='soldOut'} onClick={onCta}>{state==='soldOut'?'Sold Out':cta}</Button>}
  </div>;
}

// ── BookingPicker (booking/BookingPicker.jsx)
const TZ=[{value:'0',label:'Pacific Time'},{value:'1',label:'Mountain Time'},{value:'2',label:'Central Time'},{value:'3',label:'Eastern Time'}];
const caps:React.CSSProperties={fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase'};
export function BookingPicker({service,openDays=[4,5,6],slots=[10,11,12.5,14,15.5],timeZones=TZ,onConfirm,style}: BookingPickerProps){
  const today=new Date();today.setHours(0,0,0,0);
  const [ym,setYm]=React.useState({y:today.getFullYear(),m:today.getMonth()});
  const [day,setDay]=React.useState<number|null>(null);const [slot,setSlot]=React.useState<number|null>(null);const [tz,setTz]=React.useState(timeZones[0].value);const [h24,setH24]=React.useState(false);
  const [name,setName]=React.useState('');const [email,setEmail]=React.useState('');const [err,setErr]=React.useState('');const [done,setDone]=React.useState(false);const [busy,setBusy]=React.useState(false);const [note,setNote]=React.useState('');
  const first=new Date(ym.y,ym.m,1),n=new Date(ym.y,ym.m+1,0).getDate();
  const cells=(Array(first.getDay()).fill(0) as number[]).concat(Array.from({length:n},(_x,i)=>i+1));
  const isOpen=(dd:number)=>{const dt=new Date(ym.y,ym.m,dd);return dt>today&&openDays.includes(dt.getDay());};
  const move=(k:number)=>{const dt=new Date(ym.y,ym.m+k,1);setYm({y:dt.getFullYear(),m:dt.getMonth()});setDay(null);setSlot(null);};
  const atStart=ym.y===today.getFullYear()&&ym.m===today.getMonth();
  const fmt=(v:number)=>{const t=v+ +tz,hh=Math.floor(t),mm=t%1?'30':'00';return h24?(hh<10?'0':'')+hh+':'+mm:((hh+11)%12+1)+':'+mm+(hh<12?' AM':' PM');};
  const dateText=day?new Date(ym.y,ym.m,day).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}):'';
  const chip=(on:boolean,off=false):React.CSSProperties=>({...caps,minHeight:44,padding:'0 14px',fontSize:'var(--ca-fs-control)',color:off?'var(--ca-steel-500)':on?'var(--ca-text-on-copper)':'var(--ca-text-body)',background:on?'var(--ca-grad-copper)':off?'transparent':'var(--ca-surface-inset)',border:'1px solid '+(on?'var(--ca-copper-200)':off?'transparent':'var(--ca-border-input)'),borderRadius:'var(--ca-radius-sm)',cursor:off?'default':'pointer'});
  const box:React.CSSProperties={padding:'var(--ca-card-pad-lg)',background:'var(--ca-surface-card)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',...style};
  const meta=[service.price,service.length].filter(Boolean).join(' · ');
  const head=<div style={{display:'flex',flexWrap:'wrap',alignItems:'baseline',justifyContent:'space-between',gap:'6px 24px',paddingBottom:18,marginBottom:22,borderBottom:'1px solid var(--ca-border-subtle)'}}>
    <div><div style={{...caps,fontSize:'var(--ca-fs-h3)',lineHeight:'var(--ca-lh-tight)',color:'var(--ca-text-heading)'}}>{service.name}</div>{service.when?<div style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{service.when}</div>:null}</div>
    {meta?<div style={{...caps,fontSize:'var(--ca-fs-body)',color:'var(--ca-text-accent)'}}>{meta}</div>:null}</div>;
  if(done)return <div style={box}>{head}
    <div role="status" style={{padding:'16px 18px',fontSize:'var(--ca-fs-body)',color:'var(--ca-moss-400)',background:'var(--ca-moss-700)',border:'1px solid var(--ca-moss-400)',borderRadius:'var(--ca-radius-sm)'}}>You are booked for {dateText} at {slot!=null?fmt(slot):''}. A confirmation is on its way to {email}. Move or cancel any time from the link in that email.</div>
    <div style={{marginTop:20}}><TextLink onClick={e=>{e.preventDefault();setDone(false);setSlot(null);setDay(null);}}>Book another time</TextLink></div></div>;
  const confirm=async(e:React.FormEvent)=>{e.preventDefault();if(busy||day==null||slot==null)return;if(!name.trim()){setErr('Add your name');return;}if(!/.+@.+\..+/.test(email)){setErr('Enter a valid email');return;}setErr('');if(!onConfirm){setErr('Booking is not open here yet.');return;}setBusy(true);const bad=await settle(onConfirm({date:new Date(ym.y,ym.m,day),time:fmt(slot),name,email,note}));setBusy(false);if(bad){setErr(bad);return;}setDone(true);};
  return <div style={box}>{head}
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,300px),1fr))',gap:'32px 48px',alignItems:'start'}}>
      <div>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,marginBottom:12}}>
          <button type="button" aria-label="Previous month" disabled={atStart} onClick={()=>move(-1)} style={{...chip(false,atStart),padding:'0 12px'}}>Prev</button>
          <div style={{...caps,fontSize:'var(--ca-fs-tab)',color:'var(--ca-text-heading)'}}>{first.toLocaleString('en-US',{month:'long',year:'numeric'})}</div>
          <button type="button" aria-label="Next month" onClick={()=>move(1)} style={{...chip(false),padding:'0 12px'}}>Next</button>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(7,minmax(0,1fr))',gap:4,textAlign:'center'}}>
          {['S','M','T','W','T','F','S'].map((x,i)=><div key={'h'+i} style={{...caps,fontSize:'var(--ca-fs-micro)',padding:'4px 0',color:'var(--ca-text-muted)'}}>{x}</div>)}
          {cells.map((dd,i)=>dd?<button key={i} type="button" disabled={!isOpen(dd)} aria-pressed={dd===day} onClick={()=>{setDay(dd);setSlot(null);}} style={{...chip(dd===day,!isOpen(dd)),padding:0,fontFamily:'var(--ca-font-body)',fontWeight:700}}>{dd}</button>:<span key={i}></span>)}
        </div>
        <div style={{marginTop:10,fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>Open days are outlined.</div>
      </div>
      <div style={{display:'flex',flexDirection:'column',gap:16,minWidth:0}}>
        <div style={{display:'flex',flexWrap:'wrap',alignItems:'flex-end',gap:12}}>
          <Select label="Time zone" options={timeZones} value={tz} onChange={setTz} style={{flex:'1 1 180px'}}/>
          <div role="group" aria-label="Clock" style={{display:'flex',gap:6}}><button type="button" aria-pressed={!h24} onClick={()=>setH24(false)} style={{...chip(!h24),minHeight:52}}>12h</button><button type="button" aria-pressed={h24} onClick={()=>setH24(true)} style={{...chip(h24),minHeight:52}}>24h</button></div>
        </div>
        {day?<div><div style={{...caps,fontSize:'var(--ca-fs-label)',color:'var(--ca-cream-300)',marginBottom:8}}>Open times, {dateText}</div><div style={{display:'flex',flexWrap:'wrap',gap:8}}>{slots.map(v=><button key={v} type="button" aria-pressed={v===slot} onClick={()=>setSlot(v)} style={chip(v===slot)}>{fmt(v)}</button>)}</div></div>
        :<EmptyState>Pick an open day to see its times.</EmptyState>}
      </div>
    </div>
    {slot!=null?<form noValidate onSubmit={confirm} style={{margin:'28px 0 0',paddingTop:24,borderTop:'1px solid var(--ca-border-subtle)',display:'flex',flexDirection:'column',gap:16}}>
      <div style={{...caps,fontSize:'var(--ca-fs-card-title)',color:'var(--ca-text-heading)'}}>Your Details</div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,220px),1fr))',gap:16}}><Field label="Name" required value={name} onChange={setName}/><Field label="Email" type="email" required value={email} onChange={setEmail} error={err}/></div>
      <Field label="Note" multiline rows={2} hint="Optional." value={note} onChange={setNote}/>
      <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'12px 24px'}}><Button type="submit" disabled={busy}>Confirm Booking</Button><span style={{fontSize:'var(--ca-fs-body)'}}>{dateText}, {fmt(slot)}</span></div>
    </form>:null}
  </div>;
}

// ── Statement (blocks/Statement.jsx)
export function Statement({children,by,size='md',style}: StatementProps){
  const big=size==='lg';
  return <figure style={{margin:0,...style}}>
    <blockquote style={{margin:0,maxWidth:big?'22ch':'30ch',fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:big?'clamp(32px,5vw,64px)':'clamp(26px,3.6vw,var(--ca-fs-h2))',lineHeight:big?1.1:1.2,letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-heading)',textShadow:'var(--ca-text-shadow-forged)',textWrap:'balance'}}>{children}</blockquote>
    {by?<figcaption style={{marginTop:16,fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-control)',color:'var(--ca-text-accent)'}}>{by}</figcaption>:null}
  </figure>;
}

// ── StorySplit (blocks/StorySplit.jsx)
export function StorySplit({paragraphs=[],image,alt='',imagePosition='center',flip=false,children,style}: StorySplitProps){
  const text=<div style={{display:'flex',flexDirection:'column',gap:18,maxWidth:'40ch',order:flip?2:1}}>{paragraphs.map((p,i)=><p key={i} style={{margin:0,fontWeight:300,fontSize:'clamp(20px,2.4vw,var(--ca-fs-lede))',lineHeight:1.34,textWrap:'pretty'}}>{p}</p>)}{children}</div>;
  return <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,340px),1fr))',gap:'32px 56px',alignItems:'center',...style}}>{text}
    <div style={{order:flip?1:2,aspectRatio:'1 / 1.05',borderRadius:'var(--ca-radius-md)',overflow:'hidden',background:'var(--ca-surface-inset)',border:'1px solid var(--ca-border-subtle)',boxShadow:'var(--ca-shadow-card)'}}>{image?<img src={image} alt={alt} style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:imagePosition,display:'block'}}/>:<div style={{display:'flex',alignItems:'center',justifyContent:'center',width:'100%',height:'100%',fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-label)',color:'var(--ca-text-muted)'}}>Photo to come</div>}</div>
  </div>;
}

// ── StatRow (blocks/StatRow.jsx)
export function StatRow({items=[],variant='row',style}: StatRowProps){
  const cards=variant==='cards';
  return <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,170px),1fr))',gap:cards?'var(--ca-grid-gap)':'var(--ca-space-6) var(--ca-space-7)',...style}}>{items.map((s,i)=><div key={i} style={cards?{padding:'var(--ca-card-pad-lg)',background:'var(--ca-surface-card)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)'}:{borderTop:'2px solid var(--ca-copper-500)',paddingTop:14}}>
    <div style={{fontFamily:'var(--ca-font-display)',fontWeight:700,fontSize:'clamp(40px,5vw,64px)',lineHeight:1,letterSpacing:'var(--ca-ls-display)',color:'var(--ca-text-accent)',textShadow:'var(--ca-text-shadow-forged)'}}>{s.value}</div>
    <div style={{marginTop:8,fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-control)',color:'var(--ca-text-heading)'}}>{s.label}</div>
    {s.note?<div style={{marginTop:2,fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{s.note}</div>:null}
  </div>)}</div>;
}

// ── StepList (blocks/StepList.jsx)
export function StepList({items=[],variant='grid',numbered=true,style}: StepListProps){
  const title={margin:0,fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-card-title)',lineHeight:'var(--ca-lh-snug)',color:'var(--ca-text-heading)'};
  const body={margin:'6px 0 0',fontSize:'var(--ca-fs-body)',lineHeight:'var(--ca-lh-body)',color:'var(--ca-text-body)',textWrap:'pretty'};
  const n={fontFamily:'var(--ca-font-display)',fontWeight:700,lineHeight:1,color:'var(--ca-text-accent)'};
  if(variant==='thread')return <ol style={{listStyle:'none',margin:0,padding:0,maxWidth:760,...style}}>{items.map((s,i)=><li key={i} style={{display:'flex',gap:'var(--ca-space-5)',paddingBottom:i<items.length-1?'var(--ca-space-6)':0,position:'relative'}}>
    {i<items.length-1?<i style={{position:'absolute',left:21,top:48,bottom:4,width:2,background:'var(--ca-border-subtle)'}}></i>:null}
    <div style={{flex:'none',display:'flex',alignItems:'center',justifyContent:'center',width:44,height:44,boxSizing:'border-box',...n,fontSize:'var(--ca-fs-tab)',background:'var(--ca-surface-inset)',border:'1px solid var(--ca-copper-500)',borderRadius:'var(--ca-radius-sm)'}}>{numbered?i+1:''}</div>
    <div style={{paddingTop:6}}><h3 style={title}>{s.title}</h3><p style={body}>{s.body}</p></div>
  </li>)}</ol>;
  if(variant==='list')return <div style={{borderTop:'1px solid var(--ca-border-subtle)',...style}}>{items.map((s,i)=><div key={i} style={{display:'flex',flexWrap:'wrap',gap:'4px 32px',padding:'18px 0',borderBottom:'1px solid var(--ca-border-subtle)'}}><h3 style={{...title,flex:'0 0 240px'}}>{s.title}</h3><p style={{...body,margin:0,flex:'1 1 320px'}}>{s.body}</p></div>)}</div>;
  return <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(min(100%,230px),1fr))',gap:'var(--ca-grid-gap)',...style}}>{items.map((s,i)=><div key={i} style={{borderTop:'2px solid var(--ca-copper-500)',paddingTop:16}}>
    {numbered?<div style={{...n,fontSize:'var(--ca-fs-figure)',marginBottom:12}}>{i+1}</div>:null}<h3 style={title}>{s.title}</h3><p style={body}>{s.body}</p></div>)}</div>;
}

// ── OfferCard (blocks/OfferCard.jsx)
export function OfferCard({name,line,price,length,when,cta='Book',onCta,layout='card',style}: OfferCardProps){
  const meta=[price,length].filter(Boolean).join(' · ');
  const m=meta?<div style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-control)',color:'var(--ca-text-accent)'}}>{meta}</div>:null;
  if(layout==='row')return <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'12px 32px',padding:'22px 0',borderTop:'1px solid var(--ca-border-subtle)',...style}}>
    <div style={{flex:'1 1 320px',minWidth:0}}><h3 style={{margin:0,fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-card-title)',color:'var(--ca-text-heading)'}}>{name}</h3><p style={{margin:'4px 0 0',fontSize:'var(--ca-fs-body)',lineHeight:'var(--ca-lh-body)',textWrap:'pretty'}}>{line}</p></div>
    <div style={{flex:'0 1 200px'}}>{m}{when?<div style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{when}</div>:null}</div>
    <Button size="sm" onClick={onCta}>{cta}</Button>
  </div>;
  return <article style={{display:'flex',flexDirection:'column',gap:10,padding:'var(--ca-card-pad-lg)',background:'var(--ca-surface-card)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',...style}}>
    <h3 style={{margin:0,fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-h3)',lineHeight:'var(--ca-lh-tight)',color:'var(--ca-text-heading)'}}>{name}</h3>
    <p style={{margin:0,flex:1,fontSize:'var(--ca-fs-body)',lineHeight:'var(--ca-lh-body)',textWrap:'pretty'}}>{line}</p>
    {m}{when?<div style={{marginTop:-6,fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{when}</div>:null}
    <Button block onClick={onCta}>{cta}</Button>
  </article>;
}

// ── PlanCard (blocks/PlanCard.jsx)
export function PlanCard({name,price,per,blurb,features=[],badge,featured=false,cta='Join',onCta,sample=false,style}: PlanCardProps){
  return <article style={{position:'relative',display:'flex',flexDirection:'column',gap:14,padding:'var(--ca-card-pad-lg)',background:'var(--ca-surface-card)',border:'1px solid '+(featured?'var(--ca-copper-500)':'var(--ca-border-subtle)'),borderTop:(featured?'3px':'1px')+' solid '+(featured?'var(--ca-copper-400)':'var(--ca-border-subtle)'),borderRadius:'var(--ca-radius-lg)',boxShadow:featured?'var(--ca-shadow-lift)':'var(--ca-shadow-card)',...style}}>
    <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:8}}>
      <h3 style={{margin:0,fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-card-title)',color:'var(--ca-text-heading)'}}>{name}</h3>
      {badge?<span style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-micro)',padding:'3px 9px',color:'var(--ca-text-on-copper)',background:'var(--ca-grad-copper)',borderRadius:'var(--ca-radius-xs)'}}>{badge}</span>:sample?<span style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-badge-sub)',padding:'2px 8px',color:'var(--ca-text-muted)',border:'1px solid var(--ca-steel-400)',borderRadius:'var(--ca-radius-xs)'}}>Sample</span>:null}
    </div>
    <div style={{display:'flex',alignItems:'baseline',gap:8}}><span style={{fontFamily:'var(--ca-font-display)',fontWeight:700,fontSize:'var(--ca-fs-plan-price)',lineHeight:1,color:'var(--ca-text-heading)'}}>{price}</span>{per?<span style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{per}</span>:null}</div>
    {blurb?<p style={{margin:0,fontSize:'var(--ca-fs-body)',lineHeight:'var(--ca-lh-body)'}}>{blurb}</p>:null}
    <ul style={{listStyle:'none',margin:0,padding:'14px 0 0',flex:1,display:'flex',flexDirection:'column',gap:8,borderTop:'1px solid var(--ca-border-subtle)'}}>{features.map((f,i)=><li key={i} style={{display:'flex',gap:10,fontSize:'var(--ca-fs-control)',lineHeight:1.3}}><i style={{flex:'none',width:8,height:8,marginTop:8,background:'var(--ca-copper-500)'}}></i><span>{f}</span></li>)}</ul>
    <Button block onClick={onCta}>{cta}</Button>
  </article>;
}

// ── PersonCard (blocks/PersonCard.jsx)
export function PersonCard({name,role,bio,photo,layout='card',sample=false,style}: PersonCardProps){
  const row=layout==='row';
  return <article style={{display:'flex',flexDirection:row?'row':'column',gap:row?'var(--ca-space-5)':0,alignItems:row?'center':undefined,padding:'var(--ca-space-3)',background:'var(--ca-surface-card)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',...style}}>
    <div style={{flex:'none',width:row?120:undefined,aspectRatio:'1 / 1.05',borderRadius:'var(--ca-radius-md)',overflow:'hidden',background:'var(--ca-surface-inset)'}}>{photo?<img src={photo} alt={name} style={{width:'100%',height:'100%',objectFit:'cover',display:'block'}}/>:<div style={{display:'flex',alignItems:'center',justifyContent:'center',width:'100%',height:'100%',fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-label)',color:'var(--ca-text-muted)'}}>Photo to come</div>}</div>
    <div style={{padding:row?0:'var(--ca-space-4) var(--ca-space-3) var(--ca-space-3)',minWidth:0}}>
      <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:10}}><h3 style={{margin:0,fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-card-title)',color:'var(--ca-text-heading)'}}>{name}</h3>{sample?<span style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-badge-sub)',padding:'2px 8px',color:'var(--ca-text-muted)',border:'1px solid var(--ca-steel-400)',borderRadius:'var(--ca-radius-xs)'}}>Sample</span>:null}</div>
      {role?<div style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-label)',color:'var(--ca-text-accent)'}}>{role}</div>:null}
      {bio?<p style={{margin:'8px 0 0',fontSize:'var(--ca-fs-control)',lineHeight:'var(--ca-lh-body)',textWrap:'pretty'}}>{bio}</p>:null}
    </div>
  </article>;
}

// ── ChapterCard (blocks/ChapterCard.jsx)
export function ChapterCard({name,place,body,image,cta,onOpen,style}: ChapterCardProps){
  return <article style={{display:'flex',flexDirection:'column',padding:'var(--ca-space-3)',background:'var(--ca-surface-card)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',...style}}>
    {image?<div style={{aspectRatio:'16 / 10',borderRadius:'var(--ca-radius-md)',overflow:'hidden',background:'var(--ca-surface-inset)',marginBottom:'var(--ca-space-3)'}}><img src={image} alt="" style={{width:'100%',height:'100%',objectFit:'cover',display:'block'}}/></div>:null}
    <div style={{display:'flex',flexDirection:'column',gap:4,flex:1,padding:'var(--ca-space-2) var(--ca-space-3) var(--ca-space-3)'}}>
      {place?<div style={{fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-label)',color:'var(--ca-text-accent)'}}>{place}</div>:null}
      <h3 style={{margin:0,fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-card-title)',color:'var(--ca-text-heading)'}}>{name}</h3>
      {body?<p style={{margin:'4px 0 0',flex:1,fontSize:'var(--ca-fs-control)',lineHeight:'var(--ca-lh-body)'}}>{body}</p>:null}
      {cta?<div style={{marginTop:10}}><TextLink onClick={e=>{e.preventDefault();onOpen?.();}}>{cta}</TextLink></div>:null}
    </div>
  </article>;
}

// ── PhotoGrid (blocks/PhotoGrid.jsx)
export function PhotoGrid({items=[],variant='grid',style}: PhotoGridProps){
  const mosaic=variant==='mosaic';
  return <div style={{display:'grid',gridTemplateColumns:mosaic?'repeat(4,minmax(0,1fr))':'repeat(auto-fill,minmax(min(100%,220px),1fr))',gridAutoRows:mosaic?'minmax(120px,14vw)':undefined,gap:'var(--ca-space-3)',...style}}>{items.map((p,i)=><figure key={i} style={{margin:0,display:'flex',flexDirection:'column',gap:6,gridColumn:mosaic&&i===0?'span 2':undefined,gridRow:mosaic&&i===0?'span 2':undefined,minWidth:0}}>
    <div style={{flex:mosaic?1:undefined,aspectRatio:mosaic?undefined:'1 / 1',minHeight:0,borderRadius:'var(--ca-radius-md)',overflow:'hidden',background:'var(--ca-surface-inset)',border:'1px solid var(--ca-border-subtle)'}}>{p.image?<img src={p.image} alt={p.alt||''} style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:p.position||'center',display:'block'}}/>:<div style={{display:'flex',alignItems:'center',justifyContent:'center',width:'100%',height:'100%',fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-label)',color:'var(--ca-text-muted)'}}>Photo to come</div>}</div>
    {p.caption?<figcaption style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{p.caption}</figcaption>:null}
  </figure>)}</div>;
}

// ── LibraryCard (blocks/LibraryCard.jsx)
export function LibraryCard({title,kind,meta,image,onOpen,style}: LibraryCardProps){
  const [hover,setHover]=React.useState(false);
  return <article onClick={onOpen} onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} style={{display:'flex',gap:'var(--ca-space-4)',alignItems:'center',padding:'var(--ca-space-3)',background:'var(--ca-surface-card)',border:'1px solid '+(hover?'var(--ca-copper-600)':'var(--ca-border-subtle)'),borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',cursor:onOpen?'pointer':undefined,transition:'border var(--ca-dur-base) var(--ca-ease-forge)',...style}}>
    {image?<img src={image} alt="" style={{flex:'none',width:88,height:88,objectFit:'cover',borderRadius:'var(--ca-radius-sm)'}}/>:null}
    <div style={{minWidth:0,padding:image?0:'var(--ca-space-2) var(--ca-space-3)'}}>
      {kind?<div style={{fontFamily:'var(--ca-font-display)',fontWeight:500,textTransform:'uppercase',fontSize:'var(--ca-fs-micro)',letterSpacing:'.12em',color:'var(--ca-text-accent)'}}>{kind}</div>:null}
      <h3 style={{margin:'2px 0',fontFamily:'var(--ca-font-body)',fontWeight:700,fontSize:'var(--ca-fs-card-title)',lineHeight:'var(--ca-lh-snug)',color:'var(--ca-text-heading)'}}>{title}</h3>
      {meta?<div style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{meta}</div>:null}
    </div>
  </article>;
}

// ── RecordingPlayer (blocks/RecordingPlayer.jsx)
export function RecordingPlayer({title,kind='Recording',meta,src,style}: RecordingPlayerProps){
  const [on,setOn]=React.useState(false);const [p,setP]=React.useState(0);const ref=React.useRef<HTMLAudioElement>(null);
  const toggle=()=>{const a=ref.current;if(a){if(on)a.pause();else void a.play();}setOn(!on);};
  return <div style={{display:'flex',alignItems:'center',gap:'var(--ca-space-4)',padding:'var(--ca-space-4)',background:'var(--ca-surface-card)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',...style}}>
    {src?<audio ref={ref} src={src} onTimeUpdate={e=>setP(e.currentTarget.currentTime/(e.currentTarget.duration||1))} onEnded={()=>setOn(false)}></audio>:null}
    <button type="button" aria-label={on?'Pause':'Play'} aria-pressed={on} onClick={toggle} style={{flex:'none',display:'flex',alignItems:'center',justifyContent:'center',gap:5,width:56,height:56,padding:0,background:'var(--ca-grad-copper)',border:'1px solid var(--ca-copper-200)',borderRadius:'var(--ca-radius-sm)',boxShadow:'var(--ca-shadow-button)',cursor:'pointer'}}>
      {on?<React.Fragment><i style={{width:6,height:20,background:'var(--ca-text-on-copper)'}}></i><i style={{width:6,height:20,background:'var(--ca-text-on-copper)'}}></i></React.Fragment>:<i style={{marginLeft:5,borderLeft:'18px solid var(--ca-text-on-copper)',borderTop:'11px solid transparent',borderBottom:'11px solid transparent'}}></i>}
    </button>
    <div style={{flex:1,minWidth:0}}>
      <div style={{fontFamily:'var(--ca-font-display)',fontWeight:500,textTransform:'uppercase',fontSize:'var(--ca-fs-micro)',letterSpacing:'.12em',color:'var(--ca-text-accent)'}}>{kind}</div>
      <div style={{fontWeight:700,fontSize:'var(--ca-fs-card-title)',lineHeight:'var(--ca-lh-snug)',color:'var(--ca-text-heading)',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{title}</div>
      <div style={{display:'flex',alignItems:'center',gap:12,marginTop:8}}><div style={{flex:1,height:4,background:'var(--ca-surface-inset)',border:'1px solid var(--ca-border-subtle)',borderRadius:2}}><div style={{width:(p*100)+'%',height:'100%',background:'var(--ca-copper-500)'}}></div></div>{meta?<span style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)',whiteSpace:'nowrap'}}>{meta}</span>:null}</div>
    </div>
  </div>;
}

// ── LocationPanel (blocks/LocationPanel.jsx)
export function LocationPanel({address,items=[],areas,image,alt='',cta,onCta,style}: LocationPanelProps){
  const rows=items.filter(r=>r.value);
  return <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,320px),1fr))',gap:'32px 56px',alignItems:'center',...style}}>
    <div style={{display:'flex',flexDirection:'column',gap:20}}>
      <div style={{fontFamily:'var(--ca-font-display)',fontWeight:500,fontSize:'clamp(26px,3.2vw,36px)',lineHeight:1.2,letterSpacing:'var(--ca-ls-display)',textTransform:'uppercase',color:'var(--ca-text-heading)'}}>{address}</div>
      {rows.length?<dl style={{margin:0,borderTop:'1px solid var(--ca-border-subtle)'}}>{rows.map(r=><div key={r.label} style={{display:'flex',gap:16,padding:'12px 0',borderBottom:'1px solid var(--ca-border-subtle)'}}><dt style={{flex:'0 0 96px',fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-label)',paddingTop:3,color:'var(--ca-text-accent)'}}>{r.label}</dt><dd style={{margin:0,fontSize:'var(--ca-fs-body)'}}>{r.value}</dd></div>)}</dl>:null}
      {areas?<div style={{fontSize:'var(--ca-fs-small)',color:'var(--ca-text-muted)'}}>{areas}</div>:null}
      {cta?<div><Button onClick={onCta}>{cta}</Button></div>:null}
    </div>
    {image?<img src={image} alt={alt} style={{width:'100%',aspectRatio:'4 / 3',objectFit:'cover',borderRadius:'var(--ca-radius-md)',border:'1px solid var(--ca-border-subtle)',boxShadow:'var(--ca-shadow-card)'}}/>:null}
  </div>;
}

// ── ContactForm (blocks/ContactForm.jsx)
export function ContactForm({cta='Send Message',success='Message received. A person will write back.',optIn,messageHint,onSubmit,style}: ContactFormProps){
  const [v,setV]=React.useState({name:'',email:'',message:'',optIn:false,company:''});const [err,setErr]=React.useState('');const [sent,setSent]=React.useState(false);const [busy,setBusy]=React.useState(false);
  const set=(k:keyof typeof v)=>(x:string|boolean)=>setV(o=>({...o,[k]:x}));
  const submit=async(e:React.FormEvent)=>{e.preventDefault();if(busy)return;if(!/.+@.+\..+/.test(v.email)){setErr('Enter a valid email');return;}setErr('');if(onSubmit){setBusy(true);const bad=await settle(onSubmit(v));setBusy(false);if(bad){setErr(bad);return;}}setSent(true);};
  return <form noValidate onSubmit={submit} style={{position:'relative',display:'flex',flexDirection:'column',gap:16,padding:'var(--ca-card-pad-lg)',margin:0,minWidth:0,background:'var(--ca-surface-card)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',...style}}>
    {sent?<div role="status" style={{padding:'14px 16px',fontSize:'var(--ca-fs-body)',color:'var(--ca-moss-400)',background:'var(--ca-moss-700)',border:'1px solid var(--ca-moss-400)',borderRadius:'var(--ca-radius-sm)'}}>{success}</div>:<React.Fragment>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,180px),1fr))',gap:16}}><Field label="Name" required value={v.name} onChange={set('name')}/><Field label="Email" type="email" required value={v.email} onChange={set('email')} error={err}/></div>
      <Field label="Message" multiline rows={4} required value={v.message} onChange={set('message')} hint={messageHint}/>
      {optIn?<Checkbox checked={v.optIn} onChange={set('optIn')}>{optIn}</Checkbox>:null}
      <label aria-hidden="true" style={HONEYPOT}>Company<Input tabIndex={-1} autoComplete="off" name="company" value={v.company} onChange={e=>set('company')(e.target.value)}/></label>
      <Button block type="submit" disabled={busy}>{cta}</Button>
    </React.Fragment>}
  </form>;
}

// ── GiveForm (blocks/GiveForm.jsx)
export function GiveForm({amounts=[10,25,50,100],currency='$',monthlyLabel='Make it monthly',cta='Give',success='Thank you. A receipt is on its way to your email.',onGive,style}: GiveFormProps){
  const [amt,setAmt]=React.useState(amounts[1]||amounts[0]);const [own,setOwn]=React.useState('');const [monthly,setMonthly]=React.useState(false);const [email,setEmail]=React.useState('');const [err,setErr]=React.useState('');const [done,setDone]=React.useState(false);const [busy,setBusy]=React.useState(false);
  const value=own?parseFloat(own)||0:amt;
  const submit=async(e:React.FormEvent)=>{e.preventDefault();if(busy)return;if(!value){setErr('Choose an amount');return;}if(!/.+@.+\..+/.test(email)){setErr('Enter a valid email');return;}setErr('');if(onGive){setBusy(true);const bad=await settle(onGive({amount:value,monthly,email}));setBusy(false);if(bad){setErr(bad);return;}}setDone(true);};
  const chip=(on:boolean):React.CSSProperties=>({fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',minHeight:52,padding:'0 18px',fontSize:'var(--ca-fs-tab)',color:on?'var(--ca-text-on-copper)':'var(--ca-text-body)',background:on?'var(--ca-grad-copper)':'var(--ca-surface-inset)',border:'1px solid '+(on?'var(--ca-copper-200)':'var(--ca-border-input)'),borderRadius:'var(--ca-radius-sm)',cursor:'pointer'});
  return <form noValidate onSubmit={submit} style={{position:'relative',display:'flex',flexDirection:'column',gap:16,padding:'var(--ca-card-pad-lg)',margin:0,minWidth:0,background:'var(--ca-surface-card)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',...style}}>
    {done?<div role="status" style={{padding:'14px 16px',fontSize:'var(--ca-fs-body)',color:'var(--ca-moss-400)',background:'var(--ca-moss-700)',border:'1px solid var(--ca-moss-400)',borderRadius:'var(--ca-radius-sm)'}}>{success}</div>:<React.Fragment>
      <div role="group" aria-label="Amount" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(88px,1fr))',gap:8}}>{amounts.map(a=><button key={a} type="button" aria-pressed={!own&&a===amt} onClick={()=>{setAmt(a);setOwn('');}} style={chip(!own&&a===amt)}>{currency}{a}</button>)}</div>
      <Field label="Or your own amount" type="number" placeholder={currency+'0'} value={own} onChange={setOwn}/>
      {monthlyLabel?<Checkbox checked={monthly} onChange={setMonthly}>{monthlyLabel}</Checkbox>:null}
      <Field label="Email" type="email" required value={email} onChange={setEmail} error={err} hint="For your receipt. No account needed."/>
      <Button block type="submit" disabled={busy}>{cta}{value?' '+currency+value:''}{monthly&&value?' / month':''}</Button>
    </React.Fragment>}
  </form>;
}

// ── SpotlightDoor (spotlight/SpotlightDoor.jsx)
export function SpotlightDoor({title,meta,icon,variant='card',primary=false,onClick,href,style}: SpotlightDoorProps){
  const Tag=(href?'a':'button') as 'button';const tagProps=(href?{href}:{type:'button'}) as React.ButtonHTMLAttributes<HTMLButtonElement>;
  const [hover,setHover]=React.useState(false);
  const ev={onClick,onMouseEnter:()=>setHover(true),onMouseLeave:()=>setHover(false)};
  const mark=icon||<i style={{display:'block',width:10,height:10,background:'var(--ca-copper-500)',transform:'rotate(45deg)'}}></i>;
  if(variant==='text')return <Tag {...tagProps} {...ev} style={{textDecoration:'none',boxSizing:'border-box',display:'flex',alignItems:'baseline',justifyContent:'space-between',gap:12,width:'100%',minHeight:48,fontFamily:'var(--ca-font-body)',padding:'10px 2px',textAlign:'left',background:'none',border:0,borderBottom:'1px solid var(--ca-border-subtle)',cursor:'pointer',...style}}>
    <span style={{fontFamily:'var(--ca-font-body)',fontWeight:700,fontSize:'var(--ca-fs-body)',color:hover?'var(--ca-copper-200)':'var(--ca-text-accent)',textDecoration:'underline',textUnderlineOffset:5}}>{title}</span>{meta?<span style={{fontSize:'var(--ca-fs-meta)',color:'var(--ca-text-muted)',whiteSpace:'nowrap'}}>{meta}</span>:null}</Tag>;
  if(variant==='button')return <Tag {...tagProps} {...ev} style={{textDecoration:'none',boxSizing:'border-box',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:2,width:'100%',minHeight:56,padding:'8px 16px',fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-body)',lineHeight:1.1,color:primary?'var(--ca-text-on-copper)':hover?'var(--ca-copper-200)':'var(--ca-text-heading)',background:primary?(hover?'var(--ca-grad-copper-hover)':'var(--ca-grad-copper)'):hover?'var(--ca-surface-raised)':'var(--ca-surface-card)',border:'1px solid '+(primary?'var(--ca-copper-200)':'var(--ca-copper-600)'),borderRadius:'var(--ca-radius-sm)',boxShadow:primary?'var(--ca-shadow-button)':'var(--ca-shadow-badge)',cursor:'pointer',...style}}>
    <span>{title}</span>{meta?<span style={{fontFamily:'var(--ca-font-body)',fontWeight:400,fontSize:'var(--ca-fs-micro)',letterSpacing:0,textTransform:'none',color:primary?'var(--ca-text-on-copper)':'var(--ca-text-muted)'}}>{meta}</span>:null}</Tag>;
  return <Tag {...tagProps} {...ev} style={{textDecoration:'none',boxSizing:'border-box',display:'flex',alignItems:'center',gap:14,width:'100%',minHeight:64,fontFamily:'var(--ca-font-body)',padding:'12px 16px',textAlign:'left',background:hover?'var(--ca-surface-raised)':'var(--ca-surface-card)',border:'1px solid '+(primary||hover?'var(--ca-copper-600)':'var(--ca-border-subtle)'),borderRadius:'var(--ca-radius-lg)',boxShadow:'var(--ca-shadow-card)',cursor:'pointer',transition:'background var(--ca-dur-fast)',...style}}>
    <span style={{flex:'none',display:'flex',alignItems:'center',justifyContent:'center',width:36,height:36,background:'var(--ca-surface-inset)',border:'1px solid var(--ca-border-subtle)',borderRadius:'var(--ca-radius-sm)'}}>{mark}</span>
    <span style={{flex:1,minWidth:0}}><span style={{display:'block',fontFamily:'var(--ca-font-display)',fontWeight:500,letterSpacing:'var(--ca-ls-label)',textTransform:'uppercase',fontSize:'var(--ca-fs-door)',lineHeight:1.15,color:'var(--ca-text-heading)'}}>{title}</span>{meta?<span style={{display:'block',fontSize:'var(--ca-fs-meta)',color:'var(--ca-text-muted)'}}>{meta}</span>:null}</span>
    <i style={{flex:'none',width:9,height:9,borderRight:'2px solid var(--ca-copper-400)',borderTop:'2px solid var(--ca-copper-400)',transform:'rotate(45deg)'}}></i>
  </Tag>;
}