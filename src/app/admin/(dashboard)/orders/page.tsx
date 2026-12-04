import Link from "next/link";
import { OrderStatusForm } from "@/components/admin/OrderStatusForm";
import { nextStatuses, ORDER_STATUSES, type OrderStatus } from "@/lib/order-status";
import { formatPrice } from "@/lib/price";
import { listOrdersForAdmin } from "@/server/orders";

export const dynamic = "force-dynamic";

const label = (s: string) => s.replace("_", " ").replace(/^\w/, (c) => c.toUpperCase());
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Cairo" });

type Props = { searchParams: Promise<{ status?: string }> };

export default async function AdminOrders({ searchParams }: Props) {
  const { status } = await searchParams;
  const filter = ORDER_STATUSES.includes(status as OrderStatus) ? (status as OrderStatus) : undefined;
  const [all, orders] = await Promise.all([listOrdersForAdmin(), filter ? listOrdersForAdmin(filter) : null]);
  const rows = orders ?? all;
  const count = (s: OrderStatus) => all.filter((o) => o.status === s).length;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">Orders</h1>
      <nav className="flex flex-wrap gap-2" aria-label="Filter by status">
        <Link href="/admin/orders" className={`rounded-full border-2 border-ink px-4 py-1.5 font-extrabold ${!filter ? "bg-brand-blue text-paper" : "bg-paper"}`}>
          All <span className="opacity-70">{all.length}</span>
        </Link>
        {ORDER_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/orders?status=${s}`}
            className={`rounded-full border-2 border-ink px-4 py-1.5 font-extrabold ${filter === s ? "bg-brand-blue text-paper" : "bg-paper"}`}
          >
            {label(s)} <span className="opacity-70">{count(s)}</span>
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="rounded-2xl border-2 border-line bg-paper p-6 text-muted">No orders here yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border-2 border-line bg-paper">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-mist text-start">
              <tr>
                {["Order", "Date", "Customer", "Governorate", "Items", "Total", "Payment", "Status", "Next"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2.5 text-start font-extrabold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} className="border-t-2 border-line align-top">
                  <td className="px-3 py-2.5 font-bold">
                    <Link href={`/admin/orders/${o.id}`} className="underline">#{o.number}</Link>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{date.format(new Date(o.createdAt))}</td>
                  <td className="px-3 py-2.5">
                    {o.customerName}
                    <span className="block text-muted" dir="ltr">{o.phone}</span>
                  </td>
                  <td className="px-3 py-2.5">{o.governorate.en}</td>
                  <td className="px-3 py-2.5">{o.itemCount}</td>
                  <td className="px-3 py-2.5 font-bold whitespace-nowrap">{formatPrice(o.total, "en")}</td>
                  <td className="px-3 py-2.5">
                    {o.paymentMethod.toUpperCase()}
                    <span className={`block font-bold ${o.paymentStatus === "paid" ? "text-brand-blue" : o.paymentStatus === "failed" ? "text-brand-pink" : "text-muted"}`}>
                      {label(o.paymentStatus)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-extrabold">{label(o.status)}</td>
                  <td className="px-3 py-2.5">
                    <OrderStatusForm
                      orderId={o.id}
                      options={nextStatuses({ status: o.status, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, hasCustomDesign: o.hasCustomDesign, designsApproved: o.designsApproved })}
                      cancelWarning={
                        o.paymentMethod !== "cod" && o.paymentStatus === "paid"
                          ? `Cancel order #${o.number} and refund ${formatPrice(o.total, "en")} to the customer through Paymob? This can't be undone.`
                          : undefined
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
