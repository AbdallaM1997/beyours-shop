# BeYours — beta launch checklist

Checked on 5 December 2026 against the code on `main` and the live Supabase project (read only).
Tick items off as they're done. **You** = needs the owner (a decision, wording, an account or a
payment). **Code** = can be built without more input.

## Where things stand

The shop works end to end: storefront in Arabic and English, cart, checkout (cash on delivery,
card, wallet), accounts, AI Design Studio with 2D / 3D preview, design check, admin (overview,
orders, products, customers, settings), order emails, SEO, end-to-end tests in CI and a
performance pass. What's left is mostly real content, live accounts and a deployment.

## 1. Before anyone outside the team sees it

### Products and content — You

- [ ] **Real catalogue.** The 4 tees in the shop (Thunder Kid, Big Mouth, Peace Out, Electric Blue)
      are the starter samples: no photos, descriptions missing, and a made-up stock of 20 per size ×
      colour. Add the real tees in Admin → Products with photos, descriptions and real stock, and
      hide (untick "Show in the shop") any sample you don't sell.
- [ ] **Size chart.** The numbers on the size guide are placeholders (`src/lib/size-guide.ts`).
      Send the height / chest / length per size from your own tee pattern.
- [ ] **Returns policy.** The Shipping & returns page says: ready-made tees can be returned within 14
      days if unworn and unwashed; custom designs only if damaged or misprinted. Confirm or send
      your wording (and who pays return delivery).
- [ ] **WhatsApp number.** "Contact on WhatsApp" in the footer is plain text until there's a number.
- [ ] **Privacy policy and terms.** Drafts are live at `/ar/privacy`, `/ar/terms` (and `/en/…`),
      linked from the footer and checkout, with a "draft" banner and kept out of search. Review the
      wording (ideally with a lawyer; Egypt's Personal Data Protection Law no. 151 of 2020 and
      Consumer Protection Law no. 181 of 2018), fill in every [bracketed] item (legal name, address,
      registration / tax number, contact email, WhatsApp, VAT, how long records are kept, return
      shipping and cash refunds), then set `LEGAL_DRAFT` to false in `src/lib/legal.ts`.
- [ ] **Delivery fees and times.** All 27 governorates are set (EGP 90–150 and free from EGP 1,400 once migration `0014_delivery_fees.sql` is pushed), but every one says
      "2-4" days. Check the far ones (Upper Egypt, Sinai, Red Sea, New Valley, Matrouh) in
      Admin → Settings → Delivery fees.

### Custom tees (Studio "Add to cart") — You

- [ ] The blank tee (`custom-tee`) has **price EGP 0, no stock and is switched off**, and the
      **print price is empty**, so custom tees can't be bought yet. In Admin → Products set the
      blank's price and stock per size × colour and tick "Show in the shop". Then in Admin →
      Settings set the print price (and the extra for a second side, now 0).
- [ ] Sleeve prints (8 × 8 cm on each sleeve) need migration `0012_sleeve_prints.sql` on the live
      database (`supabase db push --remote`), then a **sleeve price** in Admin → Settings. Until it
      is set, designs with a sleeve print can be saved but not ordered.

### Test data — You decide, then Code

- [ ] The database has **8 test orders** (7 cancelled, 1 shipped) and **3 saved designs**. They
      show up in the Overview sales, Customers and order numbers. Decide whether to clear them
      before launch. Deleting is permanent, so this is done only after you confirm.

## 2. Accounts and services

### Hosting (Vercel) — You

- [ ] **No Vercel deployment found yet.** Import the GitHub repo into Vercel (Next.js preset).
- [ ] Add the environment variables from `.env.example` (Production, and Preview if wanted). Two are
      not set anywhere yet:
  - `NEXT_PUBLIC_SITE_URL` = the live address, e.g. `https://beyours.shop` (used for links in
    emails, the sitemap, share cards)
  - `CRON_SECRET` = a long random string (the daily clean-up of old drafts and kids' photos runs
    only with it; it's in `vercel.json`)
- [ ] Connect the domain and check that `https://<domain>/robots.txt` lists the sitemap. Preview
      deployments are closed to search engines automatically.

### Sign-in emails (Supabase Auth) — You

- [ ] **Custom SMTP is required before customers can log in by email.** Supabase's built-in
      sender only reaches members of your Supabase team and only a few emails an hour.
      Authentication → Emails → SMTP Settings (Resend's SMTP works once your domain is verified
      there).
- [ ] Authentication → URL Configuration: Site URL = the live domain; add
      `https://<domain>/**` to the Redirect URLs (keep localhost for development).
- [ ] Optional: Arabic / branded wording for the magic-link email template.
- [ ] Phone (SMS) login stays off (`NEXT_PUBLIC_PHONE_LOGIN_ENABLED`) until there's a paid SMS
      provider. Guest checkout works without any login.

### Payments (Paymob) — You

- [ ] The keys in use are **test keys**. Get the live secret key, public key, HMAC secret and the
      live card and wallet integration IDs, and put them in Vercel's Production variables.
      **Custom designs can't be sold without this:** they are paid online only.
- [ ] In the Paymob dashboard set the transaction processed callback to
      `https://<domain>/api/paymob/webhook` and the response callback to
      `https://<domain>/api/paymob/return`.
- [ ] After going live: one real small card payment and one wallet payment, then refund one from
      the admin order page to see the money come back.

### Order emails (Resend) — You

- [ ] Emails are sent from Resend's **test address (resend.dev)**, which only delivers to your own
      inbox. Verify your domain in Resend (DNS records), then set `EMAIL_FROM` to e.g.
      `BeYours <orders@your-domain>` and `EMAIL_REPLY_TO` to an inbox someone reads.

### AI Design Studio (Gemini) — You

- [ ] Gemini answers "unavailable" (billing / quota), so Imagine, Cartoon my photo and "Change it"
      don't work yet; text, stickers and photos do. Add billing or credits to the Google AI
      project behind `GEMINI_API_KEY`. Each picture's cost is shown in Admin → Overview.

### Team — You

- [ ] Only one staff login exists (the owner). For each person: create the login in Supabase →
      Authentication (email + password), then add them in Admin → Settings → Team as
      fulfilment or designer.

## 3. Code still to do

- [x] **Favicon / app icons.** Brand bolt icon for browser tabs, iPhone and Android home screens, a web manifest and a blue phone address bar (`scripts/make-icons.mjs` redraws them). — Code
- [ ] Footer WhatsApp link (after the number). — Code
- [x] Privacy policy and terms pages, linked from the footer and checkout (drafts until approved). — Code
- [ ] Size chart numbers (after you send them). — Code
- [ ] Clear test data (after you decide). — Code
- [x] Product page matches Figma frame 02 (no star rating until there are real reviews). — Code
- [x] Speed-ups: the Studio panels show before the editor code arrives, and Arabic headings get
      their font early (no late font switch). — Code

## 4. Beta test (after sections 1 and 2)

Invite a small group (family, friends, a few parents) for one or two weeks. On real phones
(Android Chrome and iPhone Safari), in Arabic and English, ask them to:

- [ ] Order a ready-made tee with cash on delivery, and one by card or wallet.
- [ ] Make a custom tee in the Studio (AI picture, text, sticker, own photo), save it, order it.
- [ ] Log in by email and find the order and the design under Account.

The team then:

- [ ] Approves one design and sends one back with "needs changes"; moves orders through printing →
      ready → shipped → delivered and checks each email arrives (Arabic and English).
- [ ] Cancels a paid online order (refund) and marks one as returned.
- [ ] Checks the print file of a custom order at real size before printing it.
- [ ] Collects feedback in one place (a WhatsApp group or a shared note) and turns it into fixes.

## Later (paid; ask first)

- SMS on order status changes and phone login (needs an SMS provider; cash-on-delivery customers
  may have no email).
- Upscaling picked AI art for sharper prints.
- High-resolution brand sticker files (the current ones print at about 40 DPI).
