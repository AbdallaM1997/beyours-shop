# BeYours Shop

Bilingual (Arabic / English) online store for **BeYours** — bold kids' tees (ages 2–14) with an AI Design Studio powered by Google Nano Banana, plus an admin dashboard for orders.

> **Be Different.**

## What's in this starter

| Area | Status |
| --- | --- |
| Next.js 15 (App Router) + TypeScript + Tailwind CSS v4 | ✅ set up |
| Arabic (default, RTL) / English with `next-intl` | ✅ `/ar`, `/en`, language switch |
| Brand tokens, fonts (Fredoka, Nunito, Cairo, Baloo Bhaijaan 2), logo and stickers | ✅ `src/app/globals.css`, `public/brand/` |
| Home page (hero, categories, new drop, how it works, footer) | ✅ products from Supabase (sample data if no keys) |
| Component gallery at `/ar/dev/ui` / `/en/dev/ui` | ✅ dev only |
| Supabase session refresh in middleware | ✅ `src/middleware.ts` |
| UI: Button, Badge, ProductCard, TeeShape, Nav, Footer | ✅ `src/components` |
| Supabase clients + schema with RLS + seed (products, variants, Egypt shipping zones) | ✅ `supabase/` |
| AI route `POST /api/ai/generate` with prompt guard (brands, characters, unsafe words, daily limit) | ✅ server-only |
| Price helpers in piasters + unit tests | ✅ `tests/` |
| Admin shell at `/admin` | 🟡 placeholder |
| Design Studio at `/studio` | 🟡 placeholder (M4) |
| Shop, product page, cart, size guide, shipping & returns, FAQ | ✅ M2 |
| Checkout, Paymob, accounts | ⏳ M3 |

The full plan, milestones and step-by-step Claude Code prompts are in the **BeYours E-commerce Site — Plan & Milestones** doc. Designs: [Figma draft](https://www.figma.com/design/hiq26vcRt1E2uWXXo1z3um).

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in your keys
npm run dev                  # http://localhost:3000 → redirects to /ar
```

Database (needs the [Supabase CLI](https://supabase.com/docs/guides/cli): `brew install supabase/tap/supabase`):

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase db push --remote --dry-run --include-seed   # see what would change
supabase db push --remote --include-seed              # migrations + sample data (first time)
```

## Accounts and staff

**Customers** log in without a password (`/ar/login`): an email link, or an SMS code once phone login is on. Guest checkout needs no account.

In the Supabase dashboard → **Authentication → URL Configuration**:
- **Site URL**: your live site (for now `http://localhost:3000`)
- **Redirect URLs**: add `http://localhost:3000/**` and, later, your Vercel and live domains (`https://your-domain/**`)

Supabase’s built-in email only delivers to members of your Supabase team and only a few per hour. Before real customers use email login, add your own SMTP under **Authentication → Emails → SMTP Settings**.

**Phone (SMS) login** needs an SMS provider (paid, e.g. Twilio) under **Authentication → Sign In / Providers → Phone**. Then set `NEXT_PUBLIC_PHONE_LOGIN_ENABLED=true`.

**Staff** use email + password at `/admin/login`. To add someone:
1. Supabase → **Authentication → Users → Add user → Create new user**, with their email and a strong password, and tick **Auto Confirm User**.
2. Give them a role (`owner`, `fulfilment` or `designer`): the owner does this in **Admin → Settings → Team → Add a team member** (and can change or remove roles there later). For the very first owner, use Supabase → **SQL Editor**:

```sql
update public.profiles set role = 'owner'
where id = (select id from auth.users where email = 'staff@example.com');
```

Anyone without a staff role is refused at `/admin`, even with a valid password.

## Checkout and Paymob

- Cash on delivery works as soon as `SUPABASE_SECRET_KEY` is set (orders are written by the server only).
- Card and wallet need the Paymob test or live keys in `.env.local` (see `.env.example`). A method whose integration ID is missing is hidden at checkout.
- In the Paymob dashboard, set the transaction processed callback to `https://<your-site>/api/paymob/webhook` and the response callback to `https://<your-site>/api/paymob/return`. Both are verified with `PAYMOB_HMAC_SECRET`. Locally the return route is enough to confirm test payments.
- Unpaid online orders hold their stock until Paymob reports a failure; staff can't move them to printing until they're paid.
- Refunds (owner only): cancelling a paid card or wallet order refunds the full amount through Paymob first; if Paymob refuses, the order isn't changed. For returns, use the "Refund" button on the admin order page. Partial refunds are done in the Paymob dashboard.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit tests (Vitest) |

## Project structure

```
src/
  app/[locale]/        storefront pages (ar / en)
  app/[locale]/studio/ AI Design Studio (M4)
  app/admin/           admin dashboard (English)
  app/api/ai/generate/ Nano Banana image generation endpoint
  components/          ui/ and layout/
  i18n/                routing, navigation, request config
  lib/                 price helpers, Supabase clients, sample data
  server/ai/           prompt guard + Gemini call (server only)
messages/              ar.json, en.json
supabase/              migrations + seed
public/brand/          logo and stickers
```

## Working with Claude Code

`CLAUDE.md` holds the project rules, brand tokens and progress list. Open Claude Code in this folder and follow the prompts in the plan doc, one task per session.
