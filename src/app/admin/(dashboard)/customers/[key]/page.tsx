import Link from "next/link";
import { notFound } from "next/navigation";
import { SHOP_TIME_ZONE } from "@/lib/admin-overview";
import { cn } from "@/lib/cn";
import { statusLabel, whatsappLink } from "@/lib/order-events";
import { formatPrice } from "@/lib/price";
import { colorToken } from "@/lib/products";
import { getCustomer } from "@/server/admin-customers";

export const dynamic = "force-dynamic";

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: SHOP_TIME_ZONE });
const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: SHOP_TIME_ZONE });
const DESIGN_LABELS = { draft: "Not ordered", design_check: "To check", approved: "Approved", rejected: "Needs changes" } as const;
const DESIGN_BG = { draft: "bg-mist", design_check: "bg-brand-yellow", approved: "bg-brand-lime", rejected: "bg-brand-pink text-paper" } as const;

type Props = { params: Promise<{ key: string }> };

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col rounded-2xl border-2 border-ink bg-paper p-3.5 shadow-sticker">
      <span className="text-sm font-extrabold">{label}</span>
      <span className="font-display text-xl font-bold sm:text-2xl">{value}</span>
    </div>
  );
}

/** One customer: contact, totals, where they get deliveries, every order and their saved designs. */
export default async function AdminCustomer({ params }: Props) {
  const { key } = await params;
  const customer = await getCustomer(key);
  if (!customer) notFound();
  const { summary: c, account, orders, places, designs, related } = customer;

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/customers" className="w-fit font-bold underline">← Customers</Link>

      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 dir="auto" className="font-display text-4xl font-bold">{c.name ?? c.email ?? c.phones[0] ?? "No name yet"}</h1>
          <span className={cn("rounded-full px-3 py-1 text-sm font-extrabold", c.kind === "guest" ? "bg-mist" : c.staff ? "bg-brand-yellow" : "bg-brand-lime")}>
            {c.kind === "guest" ? "Guest" : c.staff ? `Staff (${account?.role})` : "Account"}
          </span>
        </div>
        <p className="text-muted">
          {account
            ? `Account since ${account.joinedAt ? day.format(new Date(account.joinedAt)) : "—"}${account.lastSignInAt ? ` · last signed in ${dateTime.format(new Date(account.lastSignInAt))}` : ""}`
            : "Ordered without an account. Guests are grouped by phone number."}
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Fact label="Orders" value={c.orders} />
        <Fact label="Spent" value={formatPrice(c.spent, "en")} />
        <Fact label="Average order" value={formatPrice(c.paidOrders ? Math.round(c.spent / c.paidOrders) : 0, "en")} />
        <Fact label="Last order" value={c.lastOrderAt ? day.format(new Date(c.lastOrderAt)) : "—"} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_2fr]">
        <div className="flex flex-col gap-5">
          <section aria-labelledby="contact" className="flex flex-col gap-2 rounded-2xl border-2 border-line bg-paper p-4 text-sm">
            <h2 id="contact" className="font-display text-2xl font-bold">Contact</h2>
            {c.email && (
              <a href={`mailto:${c.email}`} className="w-fit break-all font-bold underline">{c.email}</a>
            )}
            {c.phones.map((p) => {
              const wa = whatsappLink(p);
              return (
                <p key={p} className="flex flex-wrap gap-3">
                  <a href={`tel:${p}`} dir="ltr" className="underline">{p}</a>
                  {wa && <a href={wa} target="_blank" rel="noreferrer" className="font-bold underline">WhatsApp</a>}
                </p>
              );
            })}
            {!c.email && c.phones.length === 0 && <p className="text-muted">No contact details yet.</p>}
            {related.map((r) => (
              <Link key={r.key} href={`/admin/customers/${r.key}`} className="w-fit rounded-lg bg-brand-yellow px-2 py-1 font-bold underline">
                {r.label}
              </Link>
            ))}
          </section>

          <section aria-labelledby="places" className="flex flex-col gap-2 rounded-2xl border-2 border-line bg-paper p-4 text-sm">
            <h2 id="places" className="font-display text-2xl font-bold">Delivers to</h2>
            {places.length ? (
              <ul className="flex flex-col gap-1">
                {places.map((p) => (
                  <li key={p} dir="auto">{p}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No orders yet.</p>
            )}
          </section>
        </div>

        <section aria-labelledby="orders" className="flex flex-col gap-3 rounded-2xl border-2 border-line bg-paper p-4">
          <h2 id="orders" className="font-display text-2xl font-bold">Orders</h2>
          {orders.length === 0 ? (
            <p className="text-muted">No orders yet.</p>
          ) : (
            <ul className="flex flex-col">
              {orders.map((o) => (
                <li key={o.id} className="flex items-start justify-between gap-3 border-t-2 border-line py-2.5 text-sm first:border-t-0 first:pt-0">
                  <div className="flex min-w-0 flex-col">
                    <span className="flex flex-wrap items-center gap-2">
                      <Link href={`/admin/orders/${o.id}`} className="font-extrabold underline">#{o.number}</Link>
                      {o.custom && <span className="rounded-full bg-brand-yellow px-2 py-0.5 text-xs font-extrabold">Custom</span>}
                    </span>
                    <span className="text-muted">{dateTime.format(new Date(o.createdAt))}</span>
                    <span dir="auto" className="truncate text-muted">
                      {o.items} {o.items === 1 ? "tee" : "tees"} · {o.place}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-col items-end">
                    <span className="font-bold">{formatPrice(o.total, "en")}</span>
                    <span className="font-extrabold">{statusLabel(o.status)}</span>
                    <span className="text-muted">
                      {o.paymentMethod.toUpperCase()} {statusLabel(o.paymentStatus).toLowerCase()}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-labelledby="designs" className="flex flex-col gap-3">
        <h2 id="designs" className="font-display text-2xl font-bold">Saved designs</h2>
        {designs.length === 0 ? (
          <p className="rounded-2xl border-2 border-line bg-paper p-4 text-muted">
            {c.kind === "account" ? "No saved Studio designs." : "No custom designs on these orders. Guests' other designs stay with their browser."}
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {designs.map((d) => (
              <li key={d.id}>
                <Link href={`/admin/designs/${d.id}`} className="flex flex-col gap-1.5 rounded-2xl border-2 border-line bg-paper p-2.5 text-sm hover:border-ink">
                  {d.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private file
                    <img src={d.previewUrl} alt="" width={160} height={168} className="aspect-[400/420] w-full rounded-xl bg-mist object-contain" />
                  ) : (
                    <span className="block aspect-[400/420] w-full rounded-xl border-2 border-ink" style={{ background: colorToken(d.color) }} />
                  )}
                  <span className={cn("w-fit rounded-full px-2 py-0.5 text-xs font-extrabold", DESIGN_BG[d.status])}>{DESIGN_LABELS[d.status]}</span>
                  <span className="text-muted">
                    {statusLabel(d.color)} · {d.size} yrs · {day.format(new Date(d.savedAt))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
