---
title: Get paid
description: Where your Space's money lands, how the owner connects the payout account, which money paths can take payment, and what Frequency takes.
category: spaces
order: 15
group: Money and plans
published: 2026-09-10
updated: 2026-12-29
audience: member
featureKeys: [payouts]
keywords: [payouts, paypal, venmo, cash app, klarna, affirm, usdc, ways to pay, bitcoin, opennode, nmi, card fields, collect.js, supplements, stripe, bank account, take payments, finder's fee, card fee, minimum price, all-in price]
status: published
---

Everything your Space receives lives on one page, **Get paid**. That is where you connect the account your money lands in, see which of your money paths can take payment today, and read what Frequency takes.

What your Space pays is a different page. See [Billing](/help/spaces/billing) for your plan, your card, and invoices. Setting up one does nothing to the other.

## Find it

1. Go to your Space and open **Manage**.
2. Pick **Money**.
3. **Get paid** is the first card, under its own heading, above Booking, Memberships, Donations and your Shop.

Anyone who can edit your Space can open the page. Only the owner can connect the account, for the reason below.

## Connect your payout account

Money moves through Stripe, and Stripe pays a person, not a page. The person it pays is the Space owner, so the owner's payout account is the one that has to exist.

1. Open **Get paid** and select **Set up payouts**, or **Finish payout setup** if you started once and stopped.
2. Fill in Stripe's own form: bank details and the ID check Stripe needs. It takes about two minutes.
3. When you finish, Stripe sends you back to your own settings, under **Receive payments**. Your Space picks the account up right away, so there is nothing to save on the Space side.

A few things worth knowing:

- One account per person. The same payout account covers every Space you own and anything you sell yourself, so if you have already set it up somewhere else, you are done.
- An admin cannot do this for the owner. If you are an admin and the account is missing, the card names the Space and asks you to get the owner to add it. That is not a permission we withheld: Stripe will only pay the account it verified.
- Changing your bank details happens in Stripe, not here. Once the account works, the card carries a **Manage payouts** button that opens your Stripe dashboard.

Your bank details never touch Frequency. Stripe holds them, the same way it holds your card on the billing side.

## Check your money paths

There are six ways a Space can take money, and Get paid lists all six under **Your money paths** with the state each one is in:

- **Memberships.** Paid tiers people join. Paid tiers open at Business; a free tier works on every plan.
- **Bookings.** Paid time on your calendar, deposit included at checkout. Deposits open at Business.
- **Orders.** Sales from your Shop. Checkout opens at Business.
- **Donations.** Your fund and the amounts people can pick. Opens at Business. A free Space takes donations only when its owner is a Crew member.
- **Tickets.** Paid tickets on an event your Space hosts. Opens at Business.
- **Journeys.** A price on a Journey this Space sells.

Three things have to be true for a path to take money: your Space is on a plan that sells (Business, Collective, Network, or Non Profit), the path has its own setup, and the payout account exists. A free Space sells nothing. The one exception is donations, which a free Space takes when its owner is a Crew member. Each path shows one of these:

- **Live.** It can take money today.
- **Ready once payouts are on.** Everything else about it is finished, and it is waiting on the owner's payout account.
- **Turned off in your settings.** You have not turned that tool on for this Space, even if payouts are live.

Set each path up from the tool that owns it. Booking, memberships, donations and your **Shop** all sit beside Get paid under **Money**. Tickets live in the event's own settings. Journeys use **Sell this Journey** on the Journey itself.

## See the ways people can pay you

Under **Ways people can pay you**, Get paid lists every way a buyer can pay this Space today: card with Apple Pay and Google Pay, Link, Cash App Pay, Klarna, Affirm, bank transfer and USDC. A tick means it is on for your account. Stripe switches each one on for your account, so a dash means it is not on yet.

Buyers never pick a payment company. They see one checkout and choose how to pay, and every sale lands in the same Orders list.

### PayPal and Venmo

Once PayPal is switched on for Frequency, the **PayPal and Venmo** row has a **Connect PayPal** button. It opens PayPal, where you sign in to your PayPal business account or make one. PayPal then sends you back to Frequency. Press **Finish**, and Frequency checks with PayPal that the account can take payments. Finish only works in the same browser you started from, within an hour. If it says the link was already used, press Connect PayPal again. If PayPal still needs you to confirm your email, do that and press Connect PayPal again.

Once connected, your products show a **PayPal or Venmo** button beside Buy. Buyers pay on the next page with PayPal's own buttons, and Venmo shows for buyers who can use it. The money goes straight into your own PayPal account, and Frequency takes no fee on it. To give a PayPal or Venmo payment back, press **Refund** on the order in your Orders tab. It goes back in full from your PayPal account. To stop, press **Disconnect**. If a buyer is in the middle of paying with PayPal, wait until that order is paid first.

### Health products and Bitcoin

Stripe does not take some health, holistic and supplement products. For those, your Space can use its own card account through NMI and its own Bitcoin account through OpenNode. Each one is your own account, opened in your name, so the money goes straight to you.

When this opens for your Space, Get paid shows a row for each one under **Ways people can pay you**:

1. Open your account with the provider first (a high-risk card account that uses the NMI gateway, or an OpenNode account).
2. Copy the keys from the provider. For NMI, that is the private security key and the public tokenization key under Settings, Security Keys, plus a webhook signing key: under Settings, Webhooks, add your site address followed by `/api/webhooks/nmi` for the Sale Success event, then copy its signing key. For OpenNode, make an API key with Invoices and Read access.
3. Paste them in and press **Check and connect**. Frequency checks the keys with the provider without charging anything, then stores them locked. Nobody can read them back, including you, so keep your own copy safe.

The row then shows **Connected** and the last four characters of the key. **Disconnect** deletes the keys. Only the owner or an admin of the Space can connect or disconnect.

#### How a buyer pays by card

Once NMI is connected, buyers of a health product see card fields on the payment page, after the shipping address. The card fields come from NMI itself, so the card number never reaches Frequency. Pressing **Pay by card** charges the exact total on your NMI account, and the order moves to paid right away, with the usual receipts and stock change. A declined card charges nothing, and the buyer can try another card. If the answer from NMI is ever lost on the way back, the webhook you added in NMI settles the order a moment later, so a charged card is never left with an unpaid order. Frequency also checks with NMI every half hour: a payment NMI approved is finished, and one NMI never charged is let go, so the buyer can pay again.

#### How a buyer pays with Bitcoin

Mark a product as a health product and, once OpenNode is connected, buyers see **Pay with Bitcoin** at checkout. Frequency asks for the shipping address, then opens OpenNode's payment page for that exact dollar amount. The buyer has an hour to pay. When OpenNode confirms the payment, the order moves to paid, your stock goes down, and both of you get the usual receipt. If the buyer never pays, the order is cancelled on its own. A buyer needs to be signed in, and health products check out on their own, separately from the rest of a cart.

#### How Frequency's fee works on health products

A card or Bitcoin payment goes straight to your own account, so Frequency's finder's fee can't come out as the sale happens. Early each month, Frequency instead sends one invoice for the fees on last month's health-product sales, by email to your plan's billing contact. You have 14 days to pay it. If it is still unpaid after that, health-product checkout for your shop pauses until the invoice is paid. PayPal sales carry no Frequency fee.

#### Refunding a health product order

Press **Refund** on the order in your Orders tab. A card order goes back in full from your own NMI account, the same day or later. If Frequency cannot get a clear answer from NMI, it says so: check the sale in NMI before you press Refund again, so the buyer is never refunded twice. Within about an hour Frequency checks with NMI or PayPal itself and finishes the order either way. If a buyer pays for the last item a moment after someone else, Frequency refunds the later card or PayPal payment in full on its own. A Bitcoin order is refunded from your OpenNode account, to an address the buyer gives you, because Frequency cannot send Bitcoin back for you yet.

## Read your rate

Under **Your rate**, Get paid shows what Frequency takes. Two rules are the whole story.

- **0% on your own people, always, on a paid Space plan, plus card processing.** A customer you brought here yourself costs you no Frequency fee. Card processing still applies, and from February 1, 2027 the seller pays it. Until then, Frequency covers it.
- **One finder's fee, only when Frequency introduced the customer.** It is charged once, with a cap, on that customer's first purchase. After that first purchase the customer is yours: 0%, plus card processing. On a membership, the finder's fee applies to the first payment only, not to renewals.

The finder's fee is the same on Business, Collective and Network. Non Profit pays no finder's fee. A paid Founding Year pays no finder's fee on any sale through January 31, 2028.

If your Space is not connected to the network, Frequency introduces no customers to it, so there is no finder's fee: **0% on everything, plus card processing**.

Tips are separate from sales. They go to Crew members and to people who own a Space on a paid plan, with no platform fee, plus card processing.

A new paid ticket, product or Journey has a small minimum price, and the form tells you what it is if you go under it. Below it, most of the sale would go to card processing. Free tickets stay free, a price you set before the minimum keeps working, and tips and donations have their own lower minimum.

Donations carry a 0% Frequency fee, always. There is no finder's fee on a donation, even when Frequency introduced the donor. A donation pays card processing only.

The receipt a donor gets wears your website theme's own letter when your theme has one, with the fund, the amount and the date. Your own copy of the gift notice stays the same.

Whether your guests cover card processing is your choice. For tickets, the ticket editor can price a ticket all-in for you once card processing comes out of your sales. One tap raises the price just enough that you keep what you typed, and guests see that one price from the start, with nothing added at checkout. For shop orders, memberships and gifts, open **Get paid** in your Space settings and tick **Guests cover card processing**. Checkout then adds a Card processing line, your guest sees it before paying, and you keep the price you set. It is off until you turn it on.

[Plans and pricing](/help/spaces/plans-and-pricing) explains what each plan turns on, and the [pricing page](/pricing) has the plan prices, the finder's fee rate and its cap.

## Know what you receive, and what you pay

You receive every sale, membership, booking deposit, donation, ticket and Journey, minus any finder's fee and, from February 1, 2027, card processing. Every sale email says which fee rule applied and what reaches your payout account. Stripe sends it to your bank on its own schedule.

You pay Frequency for your plan. That is a separate charge, and it is the only one. See [Billing](/help/spaces/billing).

## Common questions

### Do I need a plan to take money?

Yes. Only a paying account takes money. Paid tickets, paid memberships, shop checkout, booking deposits and priced Journeys open at Business. Donations open at Business too, with one exception: a free Space takes donations when its owner is a Crew member. Nothing else sells on a free Space. You can build everything on Crew (or the free Space you opened during the beta) and pick Business on the day you start charging. Nothing you built is lost either way. A payout account is what actually starts the money.

### Can customers spend a gift card code online?

Yes, in your website's shop. A gift card code your Space sold works at checkout on any product page on your Space website: the buyer taps **Have a gift card?**, types the code, and its value comes off. They pay the rest by card, so a code can cover all but the smallest amount a card can be charged. The value comes off the code the moment checkout starts, and goes back on it if they walk away, the payment fails, or you refund the order in full. A partial refund keeps the gift card spent. Every online spend shows on the code at the gift card desk on your Orders tab, beside the ones you take by hand. A code only works at the Space that sold it, and a gift card cannot buy another gift card. Bookings still take gift cards by hand at the desk.

### Who can take tips?

Crew members, and people who own a Space on a paid plan. A free Member who is not Crew does not take tips. There is no platform fee on a tip, plus card processing.

### Get paid says payments are not turned on yet. Is something wrong?

No. That line is about the platform, not your account. You can set your money paths up now, and payouts go live with the rest of billing.

### When does the money reach my bank?

On Stripe's payout schedule, to the account the owner connected. **Manage payouts** opens the Stripe dashboard, where you can see a payout and manage your bank details and payout schedule.

### Where are my sales totals?

Not on this page. Get paid answers "can I take money". **Home**, the first tab in Manage, shows your recent revenue. Orders also sit in your **Shop** console, and tickets sit on the event's manage screen.

### I am the owner and I already set up payouts. Why does a tool still say it cannot take payment?

The payout account is one of the conditions. Check the path's own setup as well: a tier, a product or a ticket that is still a draft stops that path on its own, whatever your payout account says. Check your plan too, since selling opens at Business.

### A member shows Payment failed. Did they leave?

No. Their renewal did not go through, and they are still a member while Stripe retries the card. They see the same notice on the Space and in Settings. You can cancel them from the member list if you need the seat. If the last retry fails too, the membership ends. If they pay the bill later, it comes back.

### Why do my booking page and receipts say Made with Frequency?

It is one small line at the foot of your booking page, the booking confirmation your customer gets, and the receipt for a shop order. It links to Frequency's home page, so a customer who likes how it went can find their way to hosting too. Your own copy of a booking notice does not carry it.

## Related

- [Billing](/help/spaces/billing)
- [Plans and pricing](/help/spaces/plans-and-pricing)
- [Take bookings](/help/spaces/take-bookings)
