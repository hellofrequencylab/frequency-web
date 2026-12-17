// Data for the Nocturne-layout theme pages of Bold, Wildheart, Services, CyberWitch, Mindless, Honey, Travel, Craftsman, Co-Work, Alloy and Boutique (/themes/bold, /themes/wildheart, /themes/services, /themes/cyberwitch, /themes/mindless, /themes/free-human, /themes/travel, /themes/craftsman, /themes/cowork, /themes/alloy, /themes/boutique). Default is not a theme people
// pick (New World is the default, owner ruling 2026-11-03), so it has no page here.
// The pictures are renders of each theme's own surfaces, stored under public/brand/theme-pages/<id>: the Website through the real
// site chrome and blocks, the Spotlight through the real shell on the theme's preset, the Space inside the real member shell and the
// Email through the real campaign mail (scripts/render/theme-pages-shots.render.tsx). Copy follows docs/marketing/voice-and-language-guide.md.

export type ThemeFeatureId = 'bold' | 'wildheart' | 'services' | 'cyberwitch' | 'mindless' | 'free-human' | 'travel' | 'celestial' | 'craftsman' | 'cowork' | 'alloy' | 'boutique'
export type ThemeFeatureSurface = 'site' | 'spotlight' | 'space' | 'email'

export const THEME_FEATURE_SURFACES: readonly { id: ThemeFeatureSurface; label: string; qual?: string; shot: 'site' | 'spot' | 'spacedesk' | 'email'; width: number; height: number }[] = [
  { id: 'site', label: 'Website', shot: 'site', width: 1280, height: 800 },
  { id: 'spotlight', label: 'Spotlight', qual: 'Link Page', shot: 'spot', width: 780, height: 1688 },
  { id: 'space', label: 'Space', qual: 'Profile', shot: 'spacedesk', width: 1280, height: 770 },
  { id: 'email', label: 'Email template', shot: 'email', width: 900, height: 760 },
]

/** A surface picture. `night` reads the theme's Night renders (a folder of their own); the Space page keeps Frequency's frame in
 *  both registers, so it has one picture. */
export const themeFeatureShot = (id: ThemeFeatureId, shot: string, night = false): string => `/brand/theme-pages/${id}/${night && shot !== 'spacedesk' ? 'night/' : ''}${shot}.jpg`

interface ThemeFeatureCopy {
  id: ThemeFeatureId
  /** The name on the page. */
  name: string
  /** The accent the page chips and dots wear (a Frequency token, never a hex). */
  accentVar: string
  /** Two lines under the name: the first plain, the second in the iridescent italic. */
  tagline: [string, string]
  lead: string
  /** What the look is, in one line (the signature). */
  signature: string
  /** Who it is for, shown in the "make it yours" section. */
  madeFor: string
  faq: [string, string][]
  /** True when the theme has Night pictures beside its Day ones: the preview then offers a Day and Night switch. */
  night?: true
  /** The short notes under the Day and Night chips, in this theme's own words. */
  registerNotes?: [string, string]
  /** The pages this theme's kit really ships, when they differ from the common six. */
  pages?: [string, string][]
  /** The look controls this theme really honours, when its manifest fixes some of the shared ones (THEME_LOOK_CONTROLS). */
  look?: { heading: string; setup: string; controls: [string, string][] }
  /** This theme's own words for a surface, where the shared line would promise something it does not do. */
  places?: Partial<Record<ThemeFeatureSurface, { body?: string; wears?: string; changes?: string }>>
  /** What the Space page takes from the theme, when it is not the fonts as well as the accent. */
  spaceTakes?: { line: string; note: string; carry: string }
}

export const THEME_FEATURES: Record<ThemeFeatureId, ThemeFeatureCopy> = {
  bold: {
    id: 'bold',
    name: 'Bold',
    accentVar: 'var(--fq-x-sun-neon)',
    tagline: ['Dark, graphic and direct.', 'Say it loud.'],
    lead:
      'Some rooms are not soft, and the page should not pretend they are. Bold is a charcoal ground, one bright accent, angled cuts and heavy headlines, ' +
      'read from one profile. It suits training, fitness, men’s work and anyone who runs a tough room.',
    signature: 'Charcoal ground, one bright accent, angled cuts and heavy uppercase headlines.',
    madeFor: 'training, men’s work, fitness and anyone who runs a tough room',
    faq: [
      ['Is Bold only for men’s work?', 'No. It was drawn for training and men’s groups, and it suits any room that wants to be direct. The words you write decide who it is for.'],
      ['Does it have a light version?', 'Bold is dark by design. The accent follows the season, so the page keeps a little life through the year.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Bold is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, fonts, accent and offers.'],
      ['Who owns my contacts?', 'You do. Sign-ups, RSVPs and check-ins build your list, and your list stays yours.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  wildheart: {
    id: 'wildheart',
    name: 'Wildheart',
    accentVar: 'var(--fq-x-sun-neon)',
    tagline: ['Parchment, violet,', 'and a sky that turns with the year.'],
    lead:
      'Slow, seasonal work deserves a page that keeps time with it. Wildheart is light parchment, violet, petal corners and a live sky, ' +
      'read from one profile. It suits astrology, ritual, retreats and anything that follows the year.',
    signature: 'Light parchment, violet, petal corners, and a live sky map and year journey.',
    madeFor: 'astrology, ritual, retreats and slow, seasonal work',
    faq: [
      ['What is the sky on the page?', 'A live line under the menu that names the season, the moon and the sign, so your site always knows what time of year it is.'],
      ['Is it only for astrology?', 'No. It suits retreats, ritual and any work that follows the seasons. The sky line is part of the look.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Wildheart is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, fonts, accent and offers.'],
      ['Who owns my contacts?', 'You do. Sign-ups, RSVPs and check-ins build your list, and your list stays yours.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  services: {
    id: 'services',
    name: 'Services',
    accentVar: 'var(--fq-x-aqua-neon)',
    tagline: ['Good work, done right.', 'Booked in a tap.'],
    lead:
      'People pick the one they trust, and they decide fast. Services puts your prices, your hours and a book button up front, with a ' +
      'glossy night look and a day register for bright rooms, read from one profile. It suits trades, salons, studios, clinics and anyone who shows up for clients.',
    signature: 'Night first and glossy, with a day register, one accent from six, and your services with a price and a length.',
    madeFor: 'trades, salons, studios, clinics and anyone who books, sells and shows up for clients',
    faq: [
      ['Is Services only for trades?', 'No. It has sixteen starter kits, from plumbers and cleaners to salons, tutors, trainers and clinics. Pick the closest one and change the words.'],
      ['Does it have a light version?', 'Yes. Night is the default, and Day flips the whole look for bright rooms. Switch any time from your editor.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Services is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, fonts, accent and offers.'],
      ['Who owns my contacts?', 'You do. Bookings, quotes and sign-ups build your list, and your list stays yours.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  cyberwitch: {
    id: 'cyberwitch',
    name: 'CyberWitch',
    accentVar: 'var(--fq-x-magenta-neon)',
    tagline: ['Concrete, chain-link and a spell book.', 'Spray one neon over all of it.'],
    lead:
      'Plain and polite gets scrolled past. CyberWitch is a dark, industrial look with a blackletter headline and one neon accent, for readers, ' +
      'makers, bands and anyone whose work has an edge. Your website, Spotlight, Space and emails wear it together, read from one profile.',
    signature: 'Dark only, with blackletter headlines, one lit marker phrase, riveted plates and one neon accent from five.',
    madeFor: 'readers, ritual workers, bands, labels, studios and anyone who wants a room with some edge',
    faq: [
      ['Is CyberWitch only for witches?', 'No. It has six starter kits, from practitioners and readers to bands, labels and studios. Pick the closest one and change the words.'],
      ['Does it have a light version?', 'No. CyberWitch is dark only, on purpose. If you want a bright room, pick another theme and keep your words, offers and photos.'],
      ['Can I change the neon?', 'Yes. Pick Hex, Absinthe, Ice, Blood or Venom, or set your own. The whole look follows it.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. CyberWitch is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, accent and offers.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  mindless: {
    id: 'mindless',
    name: 'Mindless',
    accentVar: 'var(--fq-x-sun-neon)',
    tagline: ['Warm ink, bone and one paint.', 'Unwind your mind.'],
    lead:
      'Calm does not have to look soft. Mindless is a warm dark look with a drip headline and one paint accent, for meditation circles, ' +
      'guides, programs and anyone who teaches stillness to people with loud lives. Your website, Spotlight, Space and emails wear it together, read from one profile.',
    signature: 'Night first with a Day register, a drip headline, paint-sticker buttons and one accent from three, with a small offset paint per section.',
    madeFor: 'meditation circles, guides, programs, studios and anyone who teaches people to slow down',
    faq: [
      ['Is Mindless only for meditation?', 'No. It has six starter kits, from circles and guides to programs, studios and a shop. Pick the closest one and change the words.'],
      ['Does it have a light version?', 'Yes. Night is the default, and Day turns it into bone paper with ink type. Switch any time from your editor.'],
      ['Can I change the paint?', 'Yes. Pick Yellow, Pink or Blue, or set your own. The whole look follows it.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Mindless is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, accent and offers.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  // Honey (code id `free-human`, owner 2026-11-18: "Change the theme name to honey"), on Frequency's own photos.
  'free-human': {
    id: 'free-human',
    name: 'Honey',
    accentVar: 'var(--fq-x-sun-neon)',
    tagline: ['Limewash, honey light', 'and a gilt arch.'],
    lead:
      'Some work is slow on purpose, and the page should feel that way too. Honey is limewash and warm light, a gilt arch and one madder accent, ' +
      'for movement, ritual, retreats and the people who gather around them. Your website, Spotlight, Space and emails wear it together, read from one profile.',
    signature: 'Limewash and a candle-dark night, a gilt arch and one madder accent, with Cormorant, Marcellus and Hanken Grotesk.',
    madeFor: 'movement, ritual, retreats and the village that gathers around them',
    faq: [
      ['Is Honey only for movement and ritual?', 'No. It has thirteen starter kits, from coaches and studios to hosts, venues and markets. Pick the closest one and change the words.'],
      ['What is the arch?', 'A gilt arch frames your main photo on the website and the Spotlight. It is part of the look, and your own photo goes inside it.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Honey is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, fonts, accent and offers.'],
      ['Who owns my contacts?', 'You do. Sign-ups, RSVPs and check-ins build your list, and your list stays yours.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  // Travel (LIVE-3260): the pictures are the kit's own Home, the story Spotlight, the "new dates" mail and a Space page, in Day and in Night
  // (scripts/render/travel-theme-page.render.tsx).
  travel: {
    id: 'travel',
    name: 'Travel',
    accentVar: 'var(--fq-x-sun-neon)',
    tagline: ['Paper and sea by day,', 'dusk at the water by night.'],
    lead:
      'A trip sells on trust: who is going, where they sleep and what it costs. Travel is warm paper, ink and a lagoon accent, one coral button and gold stamps, ' +
      'for trip leaders, retreat hosts and small travel agencies. Your website, Spotlight, Space and emails wear it together, read from one profile.',
    signature: 'Warm paper, ink and a lagoon accent, one coral button and gold stamps, with Funnel Display and Funnel Sans. Day and Night in one look.',
    madeFor: 'trip leaders, retreat hosts, small travel agencies and anyone who takes a group somewhere',
    night: true,
    registerNotes: ['Paper and sea', 'Dusk at the water'],
    pages: [
      ['Home', 'The next trip, who hosts it and a way to talk first. The first thing people see.'],
      ['Trips', 'Every date with the place, the group size and how many places are left.'],
      ['One trip', 'The days, the rooms with their prices, what is included and the deposit.'],
      ['Book a call', 'Fifteen minutes with a host before anyone decides.'],
      ['Field notes', 'Stories and packing lists from past trips.'],
      ['Gallery', 'Photos from the trips you have already run.'],
      ['Gift a trip', 'Gift cards that come off the room price.'],
      ['Alumni', 'A plan for the people who came, with new dates first.'],
      ['About and Contact', 'Who is behind it and how to reach a person.'],
    ],
    faq: [
      ['Is Travel only for travel agencies?', 'No. It suits anyone who takes a group somewhere: a week away, a weekend, a day out. The words you write decide who it is for.'],
      ['Does it have a dark version?', 'Yes. Day is warm paper with ink type. Night is dusk at the water, deep lagoon with pale type. Switch any time from your editor.'],
      ['Where do the prices come from?', 'From your own trips. Every price on the page is a ticket tier or a product you set, so the page and the checkout always agree.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Travel is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, accent and offers.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  // Co-Work (LIVE-4286), the public duplicate of Meld: the pictures are the kit's own Home, the Stack Spotlight, the New near you
  // letter and a Space page, Day only, in the Clay accent (scripts/render/cowork-theme-page.render.tsx).
  cowork: {
    id: 'cowork',
    name: 'Co-Work',
    accentVar: 'var(--fq-x-sun-neon)',
    tagline: ['Cream paper, clay and sea.', 'Work side by side, on purpose.'],
    lead:
      'People who make things on their own work better beside each other. Co-Work is cream paper with a soft grain, arches and hand-drawn tables, ' +
      'for coworking tables, study groups and maker meetups. Your website, Spotlight, Space and emails wear it together, read from one profile.',
    signature: 'Cream paper with a soft grain, arches and hand-drawn tables, clay, sea and sun, with Bricolage Grotesque and Hanken Grotesk. Day first, with a Dusk register.',
    madeFor: 'coworking tables, study groups, maker meetups and anyone who brings people together to get work done',
    night: true,
    registerNotes: ['Cream paper by day', 'Dusk, for evening tables'],
    pages: [
      ['Home', 'The next table, how a session runs and a way to find one near you. The first thing people see.'],
      ['Ways to meet', 'Coworking days, coffee meetups, show and tell and build teams, each with what to bring.'],
      ['Find a table', 'Every table with its day, its room and how many seats are left.'],
      ['Join free', 'Member, host or venue: every way in, side by side.'],
      ['Host', 'How to start a table, with the host kit and the ask round.'],
      ['About', 'Who is behind it, why it works and how to reach a person.'],
    ],
    faq: [
      ['Is Co-Work only for coworking?', 'No. It suits study groups, writing rooms, maker nights and any group that meets to get work done. The words you write decide who it is for.'],
      ['What is the ask?', 'Each table ends with a round where everyone asks for one thing. The kit has a page and a block for it, so it is part of the look.'],
      ['Does it have a dark version?', 'Yes. Day is cream paper. Dusk is the same room after sunset, deep and warm. Switch any time from your editor.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Co-Work is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, accent and offers.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  celestial: {
    id: 'celestial',
    name: 'Celestial',
    accentVar: 'var(--fq-x-sun-neon)',
    tagline: ['Parchment, gilt and candlelight.', 'A table that turns with the seasons.'],
    lead:
      'A seat at a table sells on warmth: who hosts, what the evening is like and when the next one is. Celestial is candlelit parchment and gilt, ' +
      'arched frames and a soft serif, with one accent that follows the season. Your website, Spotlight, Space and emails wear it together, read from one profile.',
    signature: 'Parchment by day and a deep night register, gilt ink with four season accents, arched frames and an engraved serif.',
    madeFor: 'supper clubs, seasonal gatherings, hosts of long-table dinners and anyone who brings people to one table',
    night: true,
    registerNotes: ['Parchment and gilt', 'Candlelight'],
    pages: [
      ['Home', 'The next gathering, who hosts it and one easy way to save a seat. The first thing people see.'],
      ['Gatherings', 'Every date on your calendar, with how many seats are left.'],
      ['The evening', 'How a night goes, from the first plate to the last candle.'],
      ['Membership', 'A seat all year for the people who keep coming back.'],
      ['Questions', 'The answers a first-timer needs, and a note to the host.'],
      ['Join the list', 'An email sign-up for the next date.'],
    ],
    faq: [
      ['Is Celestial only for supper clubs?', 'No. It suits anyone who gathers people around one table: dinners, potlucks, tea, seasonal circles. The words you write decide who it is for.'],
      ['What does the season do?', 'Pick Gilt and the accent stays gold all year. Pick a season and the accent follows it: green in spring, gold in summer, rust in autumn and ink blue in winter.'],
      ['Does it have a dark version?', 'Yes. Day is candlelit parchment. Night is a deep blue room with gilt type. Switch any time from your editor.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Celestial is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, accent and offers.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  // Craftsman (LIVE-4333): the pictures are the Workshop kit's own Home, the story Spotlight, the house kit note and a Space page, in Day
  // (scripts/render/craftsman-theme-page.render.tsx). The sample brand is made up; every photo is the theme's own.
  craftsman: {
    id: 'craftsman',
    name: 'Craftsman',
    accentVar: 'var(--fq-x-sun-neon)',
    tagline: ['Workshop leather under redwood shade,', 'stitched by hand.'],
    lead:
      'Handmade work sells on the hands that made it: the bench, the leather, the stitch. Craftsman is bone and pine, a walnut accent and a stitched edge, ' +
      'for makers who sell what they make. Your website, Spotlight, Space and emails wear it together, read from one profile.',
    signature: 'Day first with a Night register, a stitched tag mark, a redwood band and one accent from five.',
    night: true,
    madeFor: 'leatherworkers, woodworkers, makers, small workshops and anyone who sells what they make by hand',
    pages: [
      ['Home', 'The work, who makes it and a way to order. The first thing people see.'],
      ['Shop', 'Every piece with its photo, what it is made from and your price.'],
      ['Custom', 'How a custom order works, from the first message to the finished piece.'],
      ['The Maker', 'Who is behind the bench and how the work is made.'],
      ['Care', 'How to look after a piece so it lasts, and how repairs work.'],
      ['Contact', 'Where to find you and how to reach a person.'],
    ],
    faq: [
      ['Is Craftsman only for leather?', 'No. It suits anyone who makes things by hand: wood, clay, metal, cloth. The words and photos you add decide what it is about.'],
      ['Does it have a dark version?', 'Yes. Day is bone and pine with ink type. Night turns the page pine and the bands bone. Switch any time from your editor.'],
      ['Where do the prices come from?', 'From your own shop. Every price on the page is a product you set, so the page and the checkout always agree.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Craftsman is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, accent and offers.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  // Alloy (LIVE-4293, the forge at night since LIVE-4490): the pictures are the Alloy kit's own Home, the Story Spotlight, the
  // booking confirmation and a Space page, in Gold (scripts/render/alloy-showcase.render.tsx). The sample brand is made
  // up; every picture is the theme's own art.
  alloy: {
    id: 'alloy',
    name: 'Alloy',
    accentVar: 'var(--fq-x-sun-neon)',
    tagline: ['Black iron, one fire, one precious metal.', 'Slow craft, old magic.'],
    lead:
      'You made it by hand. Your site should look like it. Alloy is a workshop at night: hammered iron, candlelight, titles with a little ' +
      'magic in them and one metal you pick: gold, silver, black gold or rose gold. Your website, Spotlight and emails wear it together, and your Space page takes the metal.',
    signature: 'Dark only, with Cinzel Decorative titles, struck plates, tooled frames and one metal from four: gold, silver, black gold or rose gold.',
    madeFor: 'candle makers, knife makers, potters, bookbinders, jewelers and anyone who makes things by hand',
    look: {
      heading: 'Your metal. Your corners. Your spacing.',
      setup: 'Your metal, your corners and your spacing.',
      controls: [
        ['Metal', 'Gold, silver, black gold or rose gold'],
        ['Corners', 'Soft, subtle or square'],
        ['Spacing', 'Airy, balanced or compact'],
        ['Header', 'Full-width bar or floating pill'],
        ['Footer', 'Full or minimal'],
        ['Fonts', 'Set by the theme: Cinzel Decorative, Cinzel and Spectral'],
      ],
    },
    places: {
      spotlight: { body: 'Your link-in-bio page: your name, one main button and every way in, by the same candlelight as your website.', changes: 'Your bio link opens the shop on the first tap.' },
      space: { body: 'Your page on Frequency, where people looking for their people find you. Frequency keeps its frame; the page wears your metal and your offers.', wears: 'Frequency, with your metal' },
      site: { body: 'The shop, each piece, events, booking and membership as you need them. Built from the same blocks, so nothing is written twice.' },
    },
    spaceTakes: { line: 'wearing your metal', note: 'Frequency keeps its frame. The page wears your metal and your offers.', carry: 'Accent only' },
    pages: [
      ['Home', 'What you make, the shop and how an order works. The first thing people see.'],
      ['A piece', 'One piece up close: pictures, the price and a way to claim it.'],
      ['Sales pages', 'Starter pages for a new batch, gift cards, services, a program, membership and giving. Gift cards and giving start with a message to you.'],
      ['Book', 'Custom orders, lessons and workshops people can book.'],
      ['What’s happening', 'Open days, markets and classes, with a spot to save.'],
      ['About and contact', 'Who makes it, where to find you and how to reach a person.'],
      ['Groups and library', 'Your circles and your guides, when your Space runs them.'],
    ],
    faq: [
      ['Who is Alloy for?', 'Anyone who makes things by hand: candles, blades, books, bowls, bottles, jewelry. The words and photos you add decide what it is about.'],
      ['What does the metal do?', 'Pick gold, silver, black gold or rose gold. One metal per site: the main button, the fine lines, the icons and the titles follow it, on your website, Spotlight and emails at once.'],
      ['Does it have a light version?', 'No. Alloy is dark only, on purpose. If you want a bright room, pick another theme and keep your words, offers and photos.'],
      ['Where do the prices come from?', 'From your own shop. Every price in your shop is a product you set, so the page and the checkout always agree.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Alloy is only the dress they wear.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
  // Boutique (LIVE-4488): the pictures are the boutique-site kit's own Home (Linen, and Evening under night/), the stack Spotlight, the
  // welcome mail and a Space page in the sage accent (scripts/render/boutique-site.render.tsx, boutique-showcase.render.tsx and
  // boutique-theme-page-shots.mjs). The sample studio "Linden House" is made up; every picture is the theme's own drawn art.
  boutique: {
    id: 'boutique',
    name: 'Boutique',
    accentVar: 'var(--fq-x-sun-neon)',
    tagline: ['Linen, sage and a quiet room.', 'Slow down, you are here.'],
    lead:
      'Care work sells on how the room feels before anyone walks in. Boutique is linen and sage with a deep forest band, arched portraits, ' +
      'film grain and a wide hairline serif, for salons, spas and wellness studios. Your website, Spotlight, Space and emails wear it together, read from one profile.',
    signature: 'Linen first with an Evening register, arched portraits, film grain, a wide hairline serif over expanded caps and one accent from three: sage, clay or forest.',
    madeFor: 'salons, spas, wellness studios, stylists, therapists and anyone whose work is unhurried care',
    night: true,
    registerNotes: ['Linen', 'Evening'],
    pages: [
      ['Home', 'What you do, how it feels and a way to book. The first thing people see.'],
      ['Salon, Spa and Wellness', 'One page for each kind of care, with every service and your price.'],
      ['Team', 'The people behind the chairs and the tables.'],
      ['Events', 'Workshops, open evenings and quiet sessions people can join.'],
      ['Memberships', 'Plans and gifts for the people who keep coming back.'],
      ['Story and Journal', 'Why the room exists, and notes you write as you go.'],
      ['Visit', 'Where to find you, the hours and how to reach a person.'],
    ],
    faq: [
      ['Is Boutique only for salons?', 'No. It suits spas, wellness studios, therapists, stylists and any care that takes its time. The words and photos you add decide what it is about.'],
      ['Does it have a dark version?', 'Yes. Linen is the light register. Evening turns the bands deep forest. Switch any time from your editor.'],
      ['Where do the prices come from?', 'From your own services. Every price on the page is one you set, so the page and the booking always agree.'],
      ['Can I change it later?', 'Press Change theme in your editor. Your words, offers and photos stay saved. Boutique is only the dress they wear.'],
      ['Will my Space look exactly like my website?', 'Your Space keeps Frequency’s page frame, so people on the network always know where they are. It wears your name, fonts, accent and offers.'],
      ['What does it cost?', 'Free to start. Business when you charge.'],
    ],
  },
}

export const isThemeFeatureId = (id: string | null | undefined): id is ThemeFeatureId => id === 'bold' || id === 'wildheart' || id === 'services' || id === 'cyberwitch' || id === 'mindless' || id === 'free-human' || id === 'travel' || id === 'celestial' || id === 'craftsman' || id === 'cowork' || id === 'alloy' || id === 'boutique'
