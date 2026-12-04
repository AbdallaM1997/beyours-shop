import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderStatusForm } from "@/components/admin/OrderStatusForm";
import { RefundButton } from "@/components/admin/RefundButton";
import { StaffNoteForm } from "@/components/admin/StaffNoteForm";
import { describeEvent, statusLabel, whatsappLink } from "@/lib/order-events";
import { cancelNeedsRefund, canRefund, nextStatuses } from "@/lib/order-status";
import { formatPrice } from "@/lib/price";
import { emailConfigured } from "@/server/email";
import { getOrderForAdmin } from "@/server/orders";
import { getStaff } from "@/server/session";

export const dynamic = "force-dynamic";

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Cairo" });

const EMAIL_LABELS: Record<string, string> = {
  placed: "Order confirmation",
  shipped: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refund",
};

const DESIGN_LABELS = { draft: "not ordered", design_check: "to check", approved: "approved", rejected: "needs changes" } as const;

type Props = { params: Promise<{ id: string }> };

export default async function AdminOrderPage({ params }: Props) {
  const { id } = await params;
  const [order, staff] = await Promise.all([getOrderForAdmin(id), getStaff()]);
  if (!order) notFound();
  const owner = staff?.role === "owner";
  const total = formatPrice(order.total, "en");
  const refundable = canRefund(order);
  const refundOnCancel = cancelNeedsRefund(order);

  const a = order.address;
  const wa = whatsappLink(order.phone);
  const options = nextStatuses({
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    hasCustomDesign: order.hasCustomDesign,
    designsApproved: order.designsApproved,
  });
  const card = "flex flex-col gap-2 rounded-2xl border-2 border-line bg-paper p-5";

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <Link href="/admin/orders" className="font-bold underline">← Orders</Link>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl font-bold">Order #{order.number}</h1>
          <p className="text-muted">Placed {date.format(new Date(order.createdAt))} · {order.locale === "ar" ? "Arabic" : "English"} site</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full border-2 border-ink bg-brand-yellow px-3 py-1 font-extrabold">{statusLabel(order.status)}</span>
          <span className={`rounded-full border-2 border-ink px-3 py-1 font-extrabold ${order.paymentStatus === "paid" ? "bg-brand-lime" : "bg-mist"}`}>
            {order.paymentMethod.toUpperCase()} · {statusLabel(order.paymentStatus)}
          </span>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          <section className={card}>
            <h2 className="font-display text-2xl font-bold">Items</h2>
            <table className="w-full text-sm [&_td]:px-1.5 [&_th]:px-1.5">
              <thead>
                <tr className="text-start text-muted">
                  <th className="py-1 text-start">Tee</th>
                  <th className="py-1 text-start">Age · colour</th>
                  <th className="hidden py-1 text-start sm:table-cell">SKU</th>
                  <th className="py-1 text-end">Qty</th>
                  <th className="py-1 text-end">Total</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((i, n) => (
                  <tr key={n} className="border-t-2 border-line">
                    <td className="py-2 font-bold">
                      {i.name.en}
                      {i.designId && <span className="ms-2 rounded bg-brand-pink px-1.5 text-xs text-paper">Custom</span>}
                      {i.designId && (
                        <Link href={`/admin/designs/${i.designId}`} className="block text-xs font-bold underline">
                          Design: {DESIGN_LABELS[i.designStatus ?? "draft"]}
                        </Link>
                      )}
                    </td>
                    <td className="py-2">
                      {i.size} yrs · {i.color}
                      {i.designId && <span className="block text-xs text-muted">Tee {formatPrice(i.unitPrice, "en")} + print {formatPrice(i.customPrint, "en")}</span>}
                    </td>
                    <td className="hidden py-2 font-mono text-xs sm:table-cell">{i.sku}</td>
                    <td className="py-2 text-end">{i.qty}</td>
                    <td className="py-2 text-end whitespace-nowrap">{formatPrice((i.unitPrice + i.customPrint) * i.qty, "en")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="ms-auto flex w-full max-w-64 flex-col gap-1 border-t-2 border-ink pt-2 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatPrice(order.subtotal, "en")}</dd></div>
              <div className="flex justify-between"><dt>Shipping</dt><dd>{formatPrice(order.shippingFee, "en")}</dd></div>
              <div className="flex justify-between text-lg font-bold">
                <dt>{order.paymentMethod === "cod" ? "Collect on delivery" : "Total"}</dt>
                <dd>{formatPrice(order.total, "en")}</dd>
              </div>
            </dl>
          </section>

          <section className={card}>
            <h2 className="font-display text-2xl font-bold">History</h2>
            <ol className="flex flex-col gap-2 text-sm">
              {order.events.length === 0 && <li className="text-muted">No history recorded for this order.</li>}
              {order.events.map((e, n) => {
                const d = describeEvent(e, order.paymentMethod);
                return (
                  <li key={n} className="flex flex-wrap justify-between gap-x-4 border-s-4 border-brand-blue ps-3">
                    <span><b>{d.text}</b> <span className="text-muted">by {d.by}</span></span>
                    <time className="text-muted" dateTime={e.at}>{date.format(new Date(e.at))}</time>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <section className={card}>
            <h2 className="font-display text-xl font-bold">Next step</h2>
            <OrderStatusForm
              orderId={order.id}
              options={options}
              cancelWarning={refundOnCancel ? `Cancel order #${order.number} and refund ${total} to the customer through Paymob? This can't be undone.` : undefined}
            />
            {refundOnCancel && options.includes("cancelled") && (
              <p className="text-sm text-muted">Cancelling refunds {total} through Paymob{owner ? "" : " (owner only)"}.</p>
            )}
            {options.length === 0 && <p className="text-sm text-muted">This order is finished.</p>}
            {order.status === "design_check" && !order.designsApproved && (
              <p className="text-sm font-bold text-brand-pink">
                Printing unlocks once every custom design is approved in <Link href="/admin/designs" className="underline">Custom designs</Link>.
              </p>
            )}
            {order.paymentMethod !== "cod" && order.paymentStatus === "pending" && order.status !== "cancelled" && (
              <p className="text-sm font-bold text-brand-pink">Waiting for Paymob. It can&apos;t go to printing until it&apos;s paid.</p>
            )}
          </section>

          <section className={card}>
            <h2 className="font-display text-xl font-bold">Customer</h2>
            <p className="font-bold">{order.customerName}</p>
            <p className="flex flex-wrap gap-3">
              <a href={`tel:${order.phone}`} dir="ltr" className="underline">{order.phone}</a>
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="font-bold underline">WhatsApp</a>}
            </p>
            {order.email && <a href={`mailto:${order.email}`} className="break-all underline">{order.email}</a>}
            <p className="text-sm text-muted">{order.customerId ? "Has an account" : "Guest checkout"}</p>
            <div className="text-sm">
              <p className="font-bold">Emails to the customer</p>
              {!order.email ? (
                <p className="text-muted">No email address, so no order emails.</p>
              ) : order.emails.length > 0 ? (
                <ul className="text-muted">
                  {order.emails.map((e) => (
                    <li key={e.kind}>
                      {EMAIL_LABELS[e.kind] ?? e.kind} · <time dateTime={e.at}>{date.format(new Date(e.at))}</time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted">{emailConfigured() ? "None sent yet." : "Off: Resend isn't set up (RESEND_API_KEY, EMAIL_FROM)."}</p>
              )}
            </div>
          </section>

          <section className={card}>
            <h2 className="font-display text-xl font-bold">Deliver to</h2>
            <p>
              {a.street}, building {a.building}
              {a.floor && `, floor ${a.floor}`}
              {a.apartment && `, flat ${a.apartment}`}
            </p>
            <p>{a.city}, {a.governorate.en} <span dir="rtl">({a.governorate.ar})</span></p>
            {a.landmark && <p className="text-sm">Landmark: {a.landmark}</p>}
            {order.notes && <p className="rounded-xl bg-brand-yellow p-2 text-sm"><b>Customer note:</b> {order.notes}</p>}
          </section>

          <section className={card}>
            <StaffNoteForm orderId={order.id} note={order.staffNote} />
          </section>

          {order.paymentMethod !== "cod" && (
            <section className={`${card} text-sm`}>
              <h2 className="font-display text-xl font-bold">Paymob</h2>
              <p>Order ID: <span className="font-mono">{order.paymobOrderId ?? "—"}</span></p>
              <p>Transaction ID: <span className="font-mono">{order.paymobTransactionId ?? "—"}</span></p>
              {order.paymobRefundId && <p>Refund ID: <span className="font-mono">{order.paymobRefundId}</span></p>}
              {order.paymentStatus === "refunded" && <p className="font-bold text-brand-blue">Refunded {total}.</p>}
              {refundable && owner && (
                <div className="mt-2 flex flex-col gap-1 border-t-2 border-line pt-3">
                  <p className="text-muted">For returns or goodwill refunds. To cancel the order, use Next step instead.</p>
                  <RefundButton orderId={order.id} amount={total} />
                </div>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
