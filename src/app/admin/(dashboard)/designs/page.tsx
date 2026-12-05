import { PART_LABELS } from "@/lib/design-review";
import Link from "next/link";
import { activeOrders, QUEUE_TABS, type QueueTab } from "@/lib/design-review";
import { statusLabel } from "@/lib/order-events";
import { colorToken } from "@/lib/products";
import { listDesignQueue } from "@/server/design-review";

export const dynamic = "force-dynamic";

const TAB_LABELS: Record<QueueTab, string> = { design_check: "To check", approved: "Approved", rejected: "Needs changes" };
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Cairo" });

type Props = { searchParams: Promise<{ tab?: string }> };

/** Admin → Custom designs: every ordered Studio design waits here for a designer's check. */
export default async function AdminDesigns({ searchParams }: Props) {
  const { tab: raw } = await searchParams;
  const tab: QueueTab = QUEUE_TABS.includes(raw as QueueTab) ? (raw as QueueTab) : "design_check";
  const { items, counts } = await listDesignQueue(tab);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-4xl font-bold">Custom designs</h1>
        <p className="text-muted">Check each ordered design before it&apos;s printed. Orders with custom designs only go to printing once every design is approved.</p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label="Design check">
        {QUEUE_TABS.map((t) => (
          <Link
            key={t}
            href={t === "design_check" ? "/admin/designs" : `/admin/designs?tab=${t}`}
            aria-current={t === tab ? "page" : undefined}
            className={`rounded-full border-2 border-ink px-4 py-1.5 font-extrabold ${t === tab ? "bg-brand-blue text-paper" : "bg-paper"}`}
          >
            {TAB_LABELS[t]} <span className="opacity-70">{counts[t]}</span>
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <p className="rounded-2xl border-2 border-line bg-paper p-6 text-muted">
          {tab === "design_check" ? "Nothing to check right now." : "No designs here yet."}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((d) => {
            // Cancelled orders stay on the design page; the card shows the orders that still count.
            const orders = activeOrders(d.orders);
            return (
              <li key={d.id} className="flex gap-4 rounded-2xl border-2 border-line bg-paper p-4">
                <Link href={`/admin/designs/${d.id}`} className="shrink-0" aria-label={`Open design for order ${orders.map((o) => `#${o.number}`).join(", ")}`}>
                  {d.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private file
                    <img src={d.previewUrl} alt="" width={112} height={118} className="h-[118px] w-28 rounded-xl border-2 border-ink bg-mist object-contain" />
                  ) : (
                    <span className="block h-[118px] w-28 rounded-xl border-2 border-ink" style={{ background: colorToken(d.color) }} />
                  )}
                </Link>
                <div className="flex min-w-0 flex-col gap-1 text-sm">
                  <Link href={`/admin/designs/${d.id}`} className="font-display text-lg font-bold underline">
                    {orders.length ? orders.map((o) => `#${o.number}`).join(", ") : "No open order"}
                  </Link>
                  <span>{statusLabel(d.color)} tee · {d.size} yrs · {d.parts.map((part) => PART_LABELS[part].toLowerCase()).join(" + ")}</span>
                  {orders.map((o) => (
                    <span key={o.id} className="text-muted">
                      {o.customerName} · {statusLabel(o.status)} · {o.paymentMethod.toUpperCase()} {statusLabel(o.paymentStatus).toLowerCase()}
                    </span>
                  ))}
                  <span className="text-muted">
                    {tab === "design_check" ? `Waiting since ${date.format(new Date(orders[0]?.createdAt ?? d.createdAt))}` : d.reviewedAt && `Decided ${date.format(new Date(d.reviewedAt))}`}
                  </span>
                  {tab === "rejected" && d.reviewNote && <span className="line-clamp-2 rounded-lg bg-brand-yellow px-2 py-1">{d.reviewNote}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
