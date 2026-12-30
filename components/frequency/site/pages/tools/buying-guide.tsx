import { Plus } from 'lucide-react'
import { stories, type AppId } from '../app-studio/app-stories'
import css from './sales.module.css'

type Answer = readonly [question: string, answer: string]
const decisions: Record<AppId, Answer> = {
  maps: ['Can I try a map before I sign in?', 'Yes. Paste an outline and download a picture here. Sign in to save the map or give someone a link to a view you can revoke.'],
  qr: ['Which code should I put on a permanent sign?', 'Choose a managed code if the destination might change. The free download always opens the original address. Test the printed size with a phone before you order signs.'],
  spot: ['Do I need a website for my links?', 'No. Your Spotlight has its own address. Put your most time-sensitive link first and reuse that address when you update the list.'],
  events: ['Should I start with an event or a Circle?', 'Start with an event if you have a date and need a headcount. Choose a Circle when the same people will want to talk between meetings.'],
  chart: ['What if I only know my birth date?', 'Start with the readings that use a date. Add your birth time and place when you have them. Guessing the time can change your chart.'],
  book: ['When should I use a booking link instead of an event?', 'Use a booking link when each client chooses a time from your openings. Use an event when everyone arrives at the same time.'],
  time: ['Can I keep staff preparation separate from the public schedule?', 'Yes. Add preparation as a team task and put the guest-facing class on the event calendar. Check the day view to see both together.'],
  circles: ['Can we start before we have a meeting date?', 'Yes. Invite people into a Circle and use the conversation to choose a time. Add the event once the group has a date.'],
  cards: ['Do I need to carry a printed card?', 'No. Show your code on your phone or save a copy before you head out. A physical card adds a tap option.'],
  door: ['What if a guest’s camera or screen fails?', 'Look up the guest at the door and check them in manually. Check the admission status first so a second team member can see the same visit.'],
  members: ['Can I offer a free membership first?', 'Yes. Start with a free plan and decide which benefits come with it. Use a paid plan when you are ready to collect recurring payments.'],
  shop: ['Can I sell something buyers download?', 'Yes. Attach the digital item to its listing. A completed order gives the buyer delivery details without a shipping step.'],
  give: ['Does someone have to book a session to give?', 'No. Share the fund page directly. A visitor can choose an amount and give without choosing a date or appointment.'],
  web: ['Will adding another page replace my home page?', 'No. Add the page, choose how visitors will reach it, then preview your menu and home page before publishing.'],
  learn: ['What happens if someone stops halfway through?', 'They can return to the Journey and resume from their saved progress. Give each lesson a clear title so the next step is easy to find.'],
  staff: ['Can I give someone just the access they need?', 'Choose a role for their work in this Space. Review the invitation before sending and remove access when the work is done.'],
  messages: ['How does a request turn into a follow-up?', 'A Space inquiry goes into Sales Flow. Check its stage and value, then assign a due date to the conversation to put the next step on your calendar.'],
  drive: ['Does an open mean someone read the email?', 'No. You can see recorded opens on a contact profile and review recipient activity for a campaign. Mail software can load images automatically or block them. A recorded click is a separate signal.'],
  insight: ['How should I compare two printed signs?', 'Use a different managed code for each location. Compare scans, matched bookings and repeat visits over the same period. An unidentified scan alone cannot tell you who booked.'],
  program: ['What can I hand to a new host?', 'Write a host guide with your setup steps, materials and first meeting plan. A host can use the kit to start a Chapter without rebuilding the program.'],
  audio: ['Can someone resume an unfinished recording?', 'Yes. Return on the same browser to pick up from the saved position. Clearing browser data can erase that position.'],
  partner: ['What do partners share when they join?', 'Each accepted partner brings its public events. Owners choose which Circles and Journeys to share. Membership records, payouts and editing rights stay separate.'],
  network: ['Should I use Chapters or Partners?', 'Choose Chapters for locations your organization runs. Choose Partners to share a calendar with independent owners who keep their own settings.'],
  hunt: ['Can I prepare a route before the pilot opens?', 'Use the checklist to plan stops. Get each venue’s permission and walk the route before placing any signs. Hosting is limited to the pilot.'],
  guide: ['What happens when the published answers do not help?', 'Visitors can send their question to the Space team. Keep the most common questions in the published answers and handle personal details privately.'],
  device: ['How do I know a sticker points to the right page?', 'Check the destination before writing. Read the tag back and compare the full address, then test it with a second phone before placing the sticker.'],
  market: ['Can I list a product while Market is on hold?', 'Use Marketplace for a product sold by your Space. Local classifieds and housing listings remain on hold.'],
}

export function BuyingGuide({ id }: { id: AppId }) {
  const [question, answer] = decisions[id]
  const name = stories[id].tag
  const availability = name === 'Pilot' || name === 'On hold'
  return (
    <section className={css.questions} aria-label="Before you start">
      <span className={css.kicker}>Before you start</span>
      <div>
        {[[question, answer], [availability ? 'Who can use this now?' : 'Which plan do I need?', stories[id].access]].map(([title, body]) => (
          <details key={title}>
            <summary>{title}<Plus size={20} aria-hidden /></summary>
            <p>{body}</p>
          </details>
        ))}
      </div>
    </section>
  )
}
