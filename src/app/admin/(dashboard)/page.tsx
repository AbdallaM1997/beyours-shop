import Link from "next/link";
import { barShares, CHART_DAYS, LOW_STOCK, SHOP_TIME_ZONE, WORK_STATUSES, type SalesTotal, type WorkStatus } from "@/lib/admin-overview";
import { cn } from "@/lib/cn";
import { statusLabel } from "@/lib/order-events";
import { formatPrice } from "@/lib/price";
import { colorToken } from "@/lib/products";
import { getOverview } from "@/server/admin-overview";

export const dynamic = "force-dynamic";

const today = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: SHOP_TIME_ZONE });
const time = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: SHOP_TIME_ZONE });
// Chart days are plain dates ("2026-12-04"): read them in UTC so they never shift.
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "narrow", timeZone: "UTC" });
const dayName = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

const WORK: Record<WorkStatus, { label: string; hint: string; href: string }> = {
  new: { label: "New", hint: "to confirm", href: "/admin/orders?status=new" },
  design_check: { label: "Design check", hint: "designs to approve", href: "/admin/designs" },
  printing: { label: "Printing", hint: "on the press", href: "/admin/orders?status=printing" },
  ready: { label: "Ready", hint: "to hand to the courier", href: "/admin/orders?status=ready" },
  shipped: { label: "Shipped", hint: "on the way", href: "/admin/orders?status=shipped" },
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Stat({ title, total, note, tone = "paper" }: { title: string; total: SalesTotal | { sales: number }; note: string; tone?: "paper" | "blue" }) {
  return (
    <div className={cn("flex flex-col gap-1 rounded-2xl border-2 border-ink p-4 shadow-sticker", tone === "blue" ? "bg-brand-blue text-paper" : "bg-paper")}>
      <span className="text-sm font-extrabold">{title}</span>
      <span className="font-display text-2xl font-bold sm:text-3xl">{formatPrice(total.sales, "en")}</span>
      <span className={cn("text-sm font-bold", tone === "blue" ? "text-paper/80" : "text-muted")}>{note}</span>
    </div>
  );
}

/** Admin home: today's sales, what the team has to do next, low stock and AI spend. */
export default async function AdminOverview() {
  const data = await getOverview();
  const now = new Date();

  if (!data) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-4xl font-bold">Overview</h1>
        <p className="rounded-2xl border-2 border-line bg-paper p-6 text-muted">Connect Supabase to see the shop&apos;s numbers here.</p>
      </div>
    );
  }

  const { sales, work, recent, ai } = data;
  const shares = barShares(sales.daily.map((d) => d.sales));
  const best = sales.daily.reduce((b, d) => (d.sales > b.sales ? d : b), sales.daily[0]);

  return (
    <div className="flex flex-col gap-7">
      <div>
        <h1 className="font-display text-4xl font-bold">Overview</h1>
        <p className="text-muted">{today.format(now)} · Cairo time. Sales count cash on delivery when placed and card / wallet once paid, without cancelled or returned orders.</p>
      </div>

      <section aria-labelledby="sales" className="flex flex-col gap-3">
        <h2 id="sales" className="sr-only">Sales</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat tone="blue" title="Today" total={sales.today} note={plural(sales.today.orders, "order")} />
          <Stat title="Last 7 days" total={sales.week} note={plural(sales.week.orders, "order")} />
          <Stat title="Last 30 days" total={sales.month} note={plural(sales.month.orders, "order")} />
          <Stat title="Average order" total={{ sales: sales.averageOrder }} note="last 30 days" />
        </div>
        {sales.awaitingPayment > 0 && (
          <p className="w-fit rounded-xl bg-brand-yellow px-3 py-1.5 text-sm font-bold">
            {plural(sales.awaitingPayment, "card / wallet order")} placed in the last 30 days {sales.awaitingPayment === 1 ? "isn't" : "aren't"} paid yet, so not counted.
          </p>
        )}
      </section>

      <section aria-labelledby="todo" className="flex flex-col gap-3">
        <h2 id="todo" className="font-display text-2xl font-bold">To do</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {WORK_STATUSES.map((s) => (
            <li key={s}>
              <Link
                href={WORK[s].href}
                className={cn(
                  "flex h-full flex-col rounded-2xl border-2 p-3.5 hover:border-ink",
                  work[s] > 0 && s !== "shipped" ? "border-ink bg-brand-yellow" : "border-line bg-paper",
                )}
              >
                <span className="font-display text-3xl font-bold">{work[s]}</span>
                <span className="font-extrabold">{WORK[s].label}</span>
                <span className="text-sm text-muted">{WORK[s].hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="chart" className="flex flex-col gap-3 rounded-2xl border-2 border-line bg-paper p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="chart" className="font-display text-2xl font-bold">Sales, last {CHART_DAYS} days</h2>
          {best.sales > 0 && (
            <span className="text-sm text-muted">
              Best day: {dayName.format(new Date(best.day))}, {formatPrice(best.sales, "en")}
            </span>
          )}
        </div>
        {/* Always left to right, like the dates. */}
        <ol dir="ltr" className="flex h-44 items-end gap-1 sm:gap-2" aria-label={`Sales per day for the last ${CHART_DAYS} days`}>
          {sales.daily.map((d, i) => {
            const isToday = i === sales.daily.length - 1;
            return (
              <li key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className="sr-only">
                  {dayName.format(new Date(d.day))}: {formatPrice(d.sales, "en")}, {plural(d.orders, "order")}
                </span>
                <span
                  aria-hidden="true"
                  title={`${dayName.format(new Date(d.day))}: ${formatPrice(d.sales, "en")} · ${plural(d.orders, "order")}`}
                  className={cn("w-full max-w-10 rounded-t-md border-2 border-b-0 border-ink", isToday ? "bg-brand-pink" : "bg-brand-blue", d.sales === 0 && "border-line bg-mist")}
                  style={{ height: `${Math.max(shares[i] * 100, 3)}%` }}
                />
                <span aria-hidden="true" className={cn("text-[11px] font-bold", isToday ? "text-ink" : "text-muted")}>
                  {weekday.format(new Date(d.day))}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="recent" className="flex flex-col gap-3 rounded-2xl border-2 border-line bg-paper p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="recent" className="font-display text-2xl font-bold">Latest orders</h2>
            <Link href="/admin/orders" className="text-sm font-bold underline">All orders</Link>
          </div>
          {recent.length === 0 ? (
            <p className="text-muted">No orders yet.</p>
          ) : (
            <ul className="flex flex-col">
              {recent.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 border-t-2 border-line py-2.5 first:border-t-0 first:pt-0">
                  <div className="flex min-w-0 flex-col text-sm">
                    <Link href={`/admin/orders/${o.id}`} className="font-extrabold underline">#{o.number}</Link>
                    <span dir="auto" className="truncate">{o.customerName}</span>
                    <span className="text-muted">{time.format(new Date(o.createdAt))}</span>
                  </div>
                  <div className="flex shrink-0 flex-col items-end text-sm">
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

        <div className="flex flex-col gap-5">
          <section aria-labelledby="stock" className="flex flex-col gap-3 rounded-2xl border-2 border-line bg-paper p-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="stock" className="font-display text-2xl font-bold">Low stock</h2>
              <Link href="/admin/products" className="text-sm font-bold underline">Products</Link>
            </div>
            {data.lowStock.length === 0 ? (
              <p className="text-muted">Every size and colour in the shop has more than {LOW_STOCK} tees.</p>
            ) : (
              <>
                <p className="text-sm text-muted">Sizes and colours of products shown in the shop with {LOW_STOCK} or fewer left.</p>
                <ul className="flex flex-col">
                  {data.lowStock.map((r) => (
                    <li key={`${r.productId}-${r.size}-${r.color}`} className="flex items-center justify-between gap-3 border-t-2 border-line py-2 text-sm first:border-t-0">
                      <Link href={`/admin/products/${r.productId}`} className="flex min-w-0 items-center gap-2">
                        <span aria-hidden="true" className="size-4 shrink-0 rounded-full border-2 border-ink" style={{ background: colorToken(r.color) }} />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate font-bold underline">{r.product}</span>
                          <span className="text-muted">
                            {r.size} yrs · {statusLabel(r.color)}
                          </span>
                        </span>
                      </Link>
                      <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 font-extrabold", r.stock === 0 ? "bg-brand-pink text-paper" : "bg-brand-yellow")}>
                        {r.stock === 0 ? "Sold out" : `${r.stock} left`}
                      </span>
                    </li>
                  ))}
                </ul>
                {data.lowStockCount > data.lowStock.length && (
                  <p className="text-sm font-bold text-muted">And {data.lowStockCount - data.lowStock.length} more in Products.</p>
                )}
              </>
            )}
          </section>

          <section aria-labelledby="ai" className="flex flex-col gap-2 rounded-2xl border-2 border-line bg-paper p-4">
            <h2 id="ai" className="font-display text-2xl font-bold">Design Studio AI</h2>
            <p className="text-sm">
              Today: <strong>{plural(ai.today.requests, "request")}</strong>, {plural(ai.today.images, "picture")}
              {ai.today.blocked > 0 && <>, {ai.today.blocked} blocked</>} · {usd.format(ai.today.costUsd)}
            </p>
            <p className="text-sm text-muted">Gemini cost in the last 30 days: {usd.format(ai.monthCostUsd)} (estimated from the price list).</p>
          </section>
        </div>
      </div>
    </div>
  );
}
