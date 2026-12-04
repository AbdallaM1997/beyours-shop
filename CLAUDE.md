# BeYours Shop

Bilingual (Arabic / English) e-commerce site for BeYours, a kids' clothing brand (ages 2–14) in Egypt.
Customers buy ready-made tees or design their own print in an AI Design Studio (Google Nano Banana).
Orders are managed in an admin dashboard.

Design source: Figma file "BeYours — E-commerce Site Draft"
(https://www.figma.com/design/hiq26vcRt1E2uWXXo1z3um). Frames: 01 Home, 02 Product page,
03 AI Design Studio, 03b AI Design Studio — 3D view, 04 Admin — Orders, plus the Components board.
Plan: "BeYours E-commerce Site — Plan & Milestones" doc.

## Stack
- Next.js 15 (App Router) + TypeScript (strict) + Tailwind CSS v4 (tokens live in `src/app/globals.css` under `@theme`, no tailwind.config)
- Fonts are self-hosted with @fontsource (Fredoka, Nunito, Cairo, Baloo Bhaijaan 2), imported in `src/app/[locale]/layout.tsx`
- next-intl v4 for ar / en (`src/i18n/`, messages in `messages/*.json`, Arabic is the default locale), with full RTL for Arabic (use logical classes: ms-, me-, ps-, pe-, start-, end-)
- Supabase: Postgres, Auth, Storage; row-level security on every table. Env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (sb_publishable_), `SUPABASE_SECRET_KEY` (sb_secret_, server only)
- Fabric.js for the 2D shirt editor; React Three Fiber (three.js) for the 3D preview
- Gemini API (Nano Banana 2, model `gemini-3.1-flash-image`) via `@google/genai`, server-side only
- Paymob (cards, wallets) + cash on delivery
- Vitest for unit tests (`tests/`); Playwright for end-to-end is added in M3
- Deploy on Vercel

## Commands
- `npm run dev` start the app
- `npm run lint` / `npm run typecheck` / `npm test` / `npm run build`
- `supabase db push --remote` apply migrations in `supabase/migrations` to the linked project (Supabase CLI 3 targets the local stack without `--remote`; add `--dry-run` first)

## Brand tokens (Tailwind theme: bg-brand-blue, bg-brand-pink, text-muted, shadow-sticker, font-display ...)
- blue #2403B8, blue-light #3417C9, pink #F60883, yellow #FFBF03, lime #98F800, ink #000000, paper #FFFFFF
- Headings: Fredoka (EN) / Baloo Bhaijaan 2 (AR); body: Nunito (EN) / Cairo (AR)
- Sticker look: 3px black borders, offset shadow `4px 4px 0 #000`, rounded 16–24px, pill buttons
- Brand images live in `public/brand/` (logo, bolt, lips, peace hand)

## Rules
- Mobile-first. Every page must work at 375px wide and in RTL.
- Never call Gemini, Paymob or the Supabase service key from the browser. Use route handlers or server actions in `src/server/`.
- Every AI request goes through `src/server/ai/generate.ts`: check rate limit, moderate the prompt, wrap it with the brand style prompt, call the model, moderate the result, log cost in the `generations` table.
- Block prompts that ask for real brands, logos or known cartoon characters; return a friendly message.
- Custom designs are never printed automatically: they start in status `design_check` and need admin approval.
- Print files: transparent PNG, 300 DPI at print size (front area 25 × 30 cm), stored in Supabase Storage bucket `print-files` (private).
- Uploaded kids' photos go to bucket `uploads` (private) and are deleted after 30 days if no order uses them.
- Prices are integers in piasters (EGP × 100). Format with the locale.
- Keep components small; shared UI in `src/components/ui`. Match the Figma frames; reuse tokens, don't hardcode colors.
- Write tests for server logic (pricing, order status changes, AI guard). Run lint, typecheck and tests before saying a task is done.
- Never commit `.env*` files or keys. Ask before adding a new paid service or dependency.

## Order statuses
new → design_check (custom only) → printing → ready → shipped → delivered; side exits: cancelled, returned.

## Progress
- [x] M1 starter: Next.js, tokens, fonts, i18n (ar/en, RTL), Nav/Footer, Home page with sample products, Supabase schema + RLS + seed, AI guard + /api/ai/generate, price helpers + tests, CI
- [x] M1 remaining: /dev/ui component page (dev only), Home "New drop" reads Supabase products (`src/server/products.ts`, falls back to sample data without keys), Supabase session refresh in `src/middleware.ts`, `products.display_color` (migration 0002)
- [x] M2 Storefront: shop (`?c=boys|girls|baby`, unisex shows in boys + girls), product page (colour/size/qty → variant), cart in localStorage (`src/components/cart/cart-store.ts`, display prices only — server must recalculate at checkout), size guide, shipping & returns (fees from `shipping_zones`), FAQ. Open: real size-chart numbers (`src/lib/size-guide.ts`), returns policy wording, WhatsApp number, match Figma frame 02
- [ ] M3 Checkout, Paymob + COD, accounts, admin Orders + Products
  - [x] Accounts: customer passwordless login at `/[locale]/login` (email magic link → `/auth/callback`; SMS code behind `NEXT_PUBLIC_PHONE_LOGIN_ENABLED`, Egyptian numbers normalised in `src/lib/auth.ts`), `/[locale]/account`, guest checkout allowed (no login needed). Staff email + password at `/admin/login`; middleware redirects signed-out visitors, `admin/(dashboard)/layout.tsx` checks `profiles.role` (owner, fulfilment, designer). Session helpers in `src/server/session.ts`, actions in `src/server/auth-actions.ts`. Redirect targets always go through `safeNextPath`.
  - [x] Checkout at `/[locale]/checkout` (`src/server/checkout.ts` re-prices from the DB; stock reserved by the `place_order` SQL function, released by `cancel_order`), cash on delivery + Paymob card/wallet (Intention API, `src/server/paymob.ts`; HMAC-checked `/api/paymob/webhook` and `/api/paymob/return`, applied in `src/server/payments.ts`), order page `/[locale]/order/[id]`, order history on /account, admin Orders list with status changes (`src/server/admin-orders.ts`, rules in `src/lib/order-status.ts`)
  - [x] Admin Products at `/admin/products`: create (owner), edit details (owner; slug fixed after creating), stock grid sizes × colours (owner + fulfilment), add a colour (owner); no hard deletes, hide with "Show in the shop". Actions in `src/server/admin-products.ts` use the staff session (RLS), helpers in `src/lib/admin-products.ts`
  - [x] Admin order page `/admin/orders/[id]`: items with SKU, customer (call / WhatsApp), address, team note (`orders.staff_note`), Paymob ids, next-status form, history from `order_events` (migration 0004: trigger logs every insert / status / payment change; staff changes go through `set_order_status` / `staff_cancel_order` so the actor is recorded)
  - [x] Paymob refunds (owner only): cancelling a paid card/wallet order refunds it in full first (nothing changes if Paymob refuses); "Refund" button on the admin order page for returns. `refundPaymobPayment` in `src/server/paymob.ts` (refund, void fallback for cards), `mark_refunded` SQL function (migration 0005) records the actor; refunded-payment callbacks mark the order refunded as a backup
  - [x] Product photos: public bucket `product-images` (migration 0006: staff-only writes, 5 MB, JPEG/PNG/WebP, max 8 per product), paths `<productId>/<uuid>.<ext>` in `products.images`, first = main. Owner uploads from the browser with the staff session, then `addProductImages` / `removeProductImage` / `reorderProductImages` in `src/server/admin-products.ts` check the paths; helpers in `src/lib/product-images.ts`. Shown on shop cards, the product page gallery and the admin list; tee drawing when there are none (the cart still uses the drawing)
  - [x] Order emails (Resend, `RESEND_API_KEY` + `EMAIL_FROM`; off without them): order confirmed (COD on placing, card/wallet once paid), shipped, delivered, cancelled, refunded, in the order's language. Wording in `messages/*.json` → `email`, template in `src/lib/order-email.ts`, sending in `src/server/order-notifications.ts` (`notifyOrder` runs after the response; `order_notifications` table, migration 0007, stops repeats). Listed on the admin order page
  - [ ] SMS on status change (needs a paid SMS provider; cash-on-delivery customers may have no email)
- [ ] M4 Design Studio: editor, Nano Banana generate/edit, print export, 3D preview
  - [x] Studio page `/[locale]/studio` (frame 03): Fabric 7 editor in `src/components/studio/` (`editor.ts` StudioEditor: design units 500 × 600 = the 25 × 30 cm print area, front/back scenes, undo/redo, layers: AI, text, sticker, photo; low-res warning under 120 DPI), helpers in `src/lib/studio.ts`, white-background removal in `src/lib/remove-background.ts`. Idea panel: upload a photo, cartoon my photo, imagine (4 options at 512 px), "Change it" edits the picked AI layer. Tee panel: colour, size, layers, + text / sticker / photo
  - [x] AI pipeline in `src/server/ai/generate.ts` (`runStudioRequest`): 10 a day per customer or visitor cookie (`by_vid`), 30 per IP hash, word guard, safety model `gemini-3.5-flash-lite` on the request and on every image (`moderation.ts`), cost in `generations` (migration 0008: kind, images, reason, ip_hash; failed drawings don't use a try). Prices in `src/lib/ai-cost.ts`. Gemini billing/quota errors show "unavailable"
  - [x] Save design: the browser draws a transparent 300 DPI PNG per printed side (2953 × 3543, `src/components/studio/export.ts`, DPI tag via `src/lib/png.ts`), a tee preview and the layer pictures, and uploads them with signed upload URLs (`save.ts`). Server actions in `src/server/design-actions.ts` → `src/server/designs.ts`: `startDesign` (20 saves a day per customer/visitor, 60 per IP; plans paths `<designId>/…`), `finishDesign` (every file present, print size read from the PNG header, scene checked by `checkScene` in `src/lib/design.ts`: pictures only as `asset:<n>`). Migration 0009: `designs.color/size/print_paths/preview_path/asset_paths/ip_hash/saved_at`, bucket limits, no browser inserts. Reopen with `/[locale]/studio?design=<id>` (owner or same visitor cookie), "My designs" on /account. Each save is a new design. Daily Vercel cron `/api/cron/cleanup-designs` (needs `CRON_SECRET`) deletes drafts no order uses after 30 days and unfinished uploads after a day
  - [x] Custom tee in the cart: hidden blank product (`products.is_blank`, slug `custom-tee`, never listed; price, stock per size × colour and on/off in Admin → Products) + print prices in `shop_settings` (migration 0010; owner edits them in Admin → Settings, `src/server/admin-settings.ts`; empty print price = not on sale). Line price = blank price + print (+ second-side extra when front and back print), `customPrintPrice` in `src/lib/custom-tee.ts`. Studio "Add to cart" saves first if changed (a reopened design counts as saved) and adds a line keyed by design id with a JPEG preview. Checkout re-prices from the DB, accepts only designs of this customer / visitor cookie whose colour and size match the blank variant; `place_order` stores `custom_print_price` + `design_id` and moves the design to `design_check`. Cart, order page and admin order page show the print price. To start selling: set the blank's price, stock and "Show in the shop", then the print price
  - [x] Design check queue at `/admin/designs` (tabs To check / Approved / Needs changes; designs whose orders were all cancelled are skipped) and `/admin/designs/[id]`: print files on the tee colour with signed view/download links (`order-<n>-front.png`), layers with print DPI (soft under `MIN_PRINT_DPI` 120), uploaded pictures, orders with call/WhatsApp. Owner and designers decide: approve, needs changes (note required) or back to check; decisions are final once an order with the design is printing. Rules in `src/lib/design-review.ts`, loading in `src/server/design-review.ts`, action in `src/server/design-review-actions.ts`; migration 0011: `designs.reviewed_by/reviewed_at`, `review_design` SQL function (logs a `design` event on each order), `set_order_status` refuses printing until every design is approved (also in `canTransition`). The customer's order page shows the design status
  - [x] 3D preview (frame 03b): 2D / 3D switch and Lighting in the Studio toolbar; `src/components/studio/Tee3D.tsx` (drag to spin, 0–360° slider, Front / ¾ Left / Side / Back / ¾ Right, zoom, auto-spin, WebGL fallback) and `TeeScene.tsx` (React Three Fiber + drei: the TEE_PATH outline extruded and bevelled, each side's print drawn by `renderSides` in `export.ts` at 1024 px as a texture on the print area, collar lines, contact shadow, dashed floor ring). Loaded with `next/dynamic` only when 3D opens; the hidden editor stays mounted and edits show live. Geometry and angle helpers in `src/lib/tee-3d.ts`. Packages: three, @react-three/fiber, @react-three/drei (installed with npm 10 so CI's `npm ci` accepts the lockfile)
  - [ ] Upscale picked AI art for print (may need a paid service: ask first). Brand sticker PNGs in `public/brand/` are too small to print (40 DPI on the review page): need high-res files
- [x] M5 Admin: overview, custom designs queue, customers, settings
  - [x] Overview at `/admin` (the Orders list moved to `/admin/orders`): sales today / 7 days / 30 days / average order in Cairo days (COD counts when placed, card / wallet once paid, cancelled and returned left out; unpaid online orders noted), To do counts per open status (design check links to the queue), 14-day sales bars, latest 6 orders, low stock (≤ 3 per size × colour of products in the shop, blank included), Studio AI requests and Gemini cost. Pure helpers in `src/lib/admin-overview.ts`, loading in `src/server/admin-overview.ts`
  - [x] Customers at `/admin/customers`: one row per account (with or without orders; staff who ordered show as Staff) and per guest phone, orders / counted / spent / last order, search by name, email or phone (010… or +20…, Arabic digits), tabs All / With account / Guests. `/admin/customers/[key]` (key = account id or `guest-<phone digits>`): contact with call / WhatsApp, totals, delivery places, orders, saved designs (the account's own plus designs on these orders), links between an account and guest orders with the same phone. Helpers in `src/lib/admin-customers.ts`, loading in `src/server/admin-customers.ts` (reads the latest 5,000 orders and Auth users 1,000 a page)
  - [x] Settings `/admin/settings`: custom print prices (M4), Delivery fees (fee in EGP, 0 = free, and days like "2-4" per governorate; owner saves, everyone sees; `saveShippingFees`), Team (staff with role and last sign-in; owner changes others' roles or removes access, never their own, so an owner always remains; adds an existing Auth user by email: `changeStaffRole` / `addTeamMember` with the service client, logged with `console.info`). Staff logins are still created in Supabase → Authentication (with a password). Rules in `src/lib/admin-settings.ts`, actions in `src/server/admin-settings.ts`, team loading in `src/server/admin-team.ts`
- [ ] M6 QA, performance, SEO, beta
