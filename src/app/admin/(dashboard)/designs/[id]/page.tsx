import Link from "next/link";
import { notFound } from "next/navigation";
import { DesignReviewForm } from "@/components/admin/DesignReviewForm";
import { activeOrders, canReview, PART_LABELS } from "@/lib/design-review";
import { statusLabel, whatsappLink } from "@/lib/order-events";
import { colorToken } from "@/lib/products";
import { MIN_PRINT_DPI, type StudioSide } from "@/lib/studio";
import { placementPx, type Placement } from "@/lib/tee-pattern";
import { getDesignForReview } from "@/server/design-review";
import { getStaff } from "@/server/session";

export const dynamic = "force-dynamic";

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Cairo" });
const STATUS_LABELS = { draft: "Not ordered", design_check: "To check", approved: "Approved", rejected: "Needs changes" } as const;
const STATUS_BG = { draft: "bg-mist", design_check: "bg-brand-yellow", approved: "bg-brand-lime", rejected: "bg-brand-pink text-paper" } as const;
const KIND_LABELS = { ai: "AI art", text: "Text", sticker: "Sticker", photo: "Photo", unknown: "Layer" } as const;
const SIDE_LABELS: Record<StudioSide, string> = { ...PART_LABELS, back: "Back" };
const cm = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
/** Size and place of a print file, as the printer needs it. */
function placementText(p: Placement) {
  const px = placementPx(p);
  return `${cm(p.width)} × ${cm(p.height)} cm · ${px.width} × ${px.height} px at ${p.dpi} DPI`;
}
/** Grey and white squares behind the print file, so transparent areas show. */
const CHECKER = "bg-[conic-gradient(var(--color-line)_25%,var(--color-paper)_0_50%,var(--color-line)_0_75%,var(--color-paper)_0)] bg-[length:16px_16px]";

type Props = { params: Promise<{ id: string }> };

export default async function AdminDesignPage({ params }: Props) {
  const { id } = await params;
  const [design, staff] = await Promise.all([getDesignForReview(id), getStaff()]);
  if (!design) notFound();

  const orders = activeOrders(design.orders);
  const canDecide = staff?.role === "owner" || staff?.role === "designer";
  // Whether any decision is still possible (the form hides the current one).
  const open = (["approved", "rejected", "design_check"] as const).some((to) => canReview(design.status, design.orders.map((o) => o.status), to).ok);
  const lowRes = design.layers.filter((l) => l.lowRes);
  const card = "flex flex-col gap-2 rounded-2xl border-2 border-line bg-paper p-5";

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <Link href="/admin/designs" className="font-bold underline">← Custom designs</Link>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl font-bold">
            Design for {orders.length ? orders.map((o) => `#${o.number}`).join(", ") : "no open order"}
          </h1>
          <p className="text-muted">
            {statusLabel(design.color)} {design.garment} · {design.size} yrs · prints on the {design.parts.map((part) => PART_LABELS[part].toLowerCase()).join(", ")}
          </p>
        </div>
        <span className={`rounded-full border-2 border-ink px-3 py-1 font-extrabold ${STATUS_BG[design.status]}`}>{STATUS_LABELS[design.status]}</span>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-4">
          <section className={card}>
            <h2 className="font-display text-2xl font-bold">Print files</h2>
            <p className="text-sm text-muted">
              Transparent PNGs, one per piece of the {design.garment} with ink, cut to the ink and made for the {design.size} yrs {design.garment}. Body prints are placed from the middle of
              the neckline, sleeve prints from the top of the shoulder seam. Shown on the tee colour.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {design.printFiles.map((f) => (
                <figure key={f.part} className="flex flex-col gap-2">
                  <figcaption>
                    <span className="font-extrabold">{PART_LABELS[f.part]}</span>
                    <span className="block text-xs text-muted">
                      {placementText(f.placement)}
                      {f.part === "front" || f.part === "back" ? ` · top ${cm(f.placement.y)} cm below the neckline` : ""}
                    </span>
                  </figcaption>
                  <div className="overflow-hidden rounded-xl border-2 border-ink" style={{ background: colorToken(design.color), aspectRatio: `${f.placement.width} / ${f.placement.height}` }}>
                    {f.viewUrl && (
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private file
                      <img src={f.viewUrl} alt={`Print file, ${PART_LABELS[f.part].toLowerCase()}`} className="size-full object-contain" />
                    )}
                  </div>
                  <div className="flex flex-wrap gap-3 text-sm">
                    {f.downloadUrl && (
                      <a href={f.downloadUrl} className="rounded-full border-2 border-ink bg-brand-yellow px-3 py-1 font-extrabold">
                        Download {f.fileName}
                      </a>
                    )}
                    {f.viewUrl && <a href={f.viewUrl} target="_blank" rel="noreferrer" className="self-center font-bold underline">Open full size</a>}
                  </div>
                </figure>
              ))}
            </div>
          </section>

          <section className={card}>
            <h2 className="font-display text-2xl font-bold">Layers</h2>
            {lowRes.length > 0 && (
              <p role="note" className="rounded-xl bg-brand-yellow p-2 text-sm font-bold">
                {lowRes.length === 1 ? "One picture prints" : `${lowRes.length} pictures print`} below {MIN_PRINT_DPI} DPI and may look soft. Check the full-size file before approving.
              </p>
            )}
            <table className="w-full text-sm [&_td]:px-1.5 [&_th]:px-1.5">
              <thead>
                <tr className="text-muted">
                  <th className="py-1 text-start">Side</th>
                  <th className="py-1 text-start">Layer</th>
                  <th className="py-1 text-start">Content</th>
                  <th className="py-1 text-end">Print quality</th>
                </tr>
              </thead>
              <tbody>
                {design.layers.map((l, n) => (
                  <tr key={n} className="border-t-2 border-line">
                    <td className="py-2">{SIDE_LABELS[l.side]}</td>
                    <td className="py-2 font-bold">{KIND_LABELS[l.kind]}</td>
                    <td className="py-2" dir="auto">{l.text ?? l.name}</td>
                    <td className={`py-2 text-end whitespace-nowrap ${l.lowRes ? "font-extrabold text-brand-pink" : ""}`}>
                      {l.dpi !== undefined ? `${l.dpi} DPI${l.lowRes ? " · soft" : ""}` : "Sharp (text)"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {design.assetUrls.length > 0 && (
              <>
                <h3 className="mt-2 font-extrabold">Pictures as uploaded</h3>
                <ul className="flex flex-wrap gap-2">
                  {design.assetUrls.map((u, n) => (
                    <li key={n}>
                      <a href={u} target="_blank" rel="noreferrer" className={`block size-24 overflow-hidden rounded-xl border-2 border-ink ${CHECKER}`} aria-label={`Picture ${n + 1}, full size`}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private file */}
                        <img src={u} alt="" className="size-full object-contain" />
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <section className={card}>
            <h2 className="font-display text-xl font-bold">Decision</h2>
            {design.reviewedAt && (
              <p className="text-sm text-muted">
                {STATUS_LABELS[design.status]} by {design.reviewedBy ?? "staff"} · {date.format(new Date(design.reviewedAt))}
              </p>
            )}
            {design.reviewNote && <p className="rounded-xl bg-brand-yellow p-2 text-sm" dir="auto">{design.reviewNote}</p>}
            {!canDecide ? (
              <p className="text-sm text-muted">Designers and the owner approve designs. You can download the print files.</p>
            ) : open ? (
              <DesignReviewForm key={design.status} designId={design.id} status={design.status} />
            ) : (
              <p className="text-sm text-muted">
                {orders.length ? "An order with this design is already printing, so the decision is final." : "This design isn't on an open order."}
              </p>
            )}
          </section>

          {design.previewUrl && (
            <section className={card}>
              <h2 className="font-display text-xl font-bold">On the tee</h2>
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private file */}
              <img src={design.previewUrl} alt="Tee preview the customer saw" className="w-full rounded-xl bg-mist" />
            </section>
          )}

          <section className={card}>
            <h2 className="font-display text-xl font-bold">Orders</h2>
            {design.orders.length === 0 && <p className="text-sm text-muted">Not on any order.</p>}
            <ul className="flex flex-col gap-3 text-sm">
              {design.orders.map((o) => {
                const wa = whatsappLink(o.phone);
                return (
                  <li key={o.id} className="flex flex-col gap-0.5 border-s-4 border-brand-blue ps-3">
                    <Link href={`/admin/orders/${o.id}`} className="font-extrabold underline">Order #{o.number}</Link>
                    <span>
                      {statusLabel(o.status)} · {o.paymentMethod.toUpperCase()} {statusLabel(o.paymentStatus).toLowerCase()} · {o.qty} {o.qty === 1 ? "tee" : "tees"}
                    </span>
                    <span>{o.customerName}</span>
                    <span className="flex flex-wrap gap-3">
                      <a href={`tel:${o.phone}`} dir="ltr" className="underline">{o.phone}</a>
                      {wa && <a href={wa} target="_blank" rel="noreferrer" className="font-bold underline">WhatsApp</a>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
