/**
 * Customer emails about an order: which status change sends which email, and the email itself
 * (subject, HTML and plain text) in the order's language. No sending here: see src/server/order-notifications.ts.
 */
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import type { OrderStatus, PaymentStatus } from "./order-status";
import { formatPrice } from "./price";
import { sizeLabel } from "./products";

export const ORDER_EMAIL_KINDS = ["placed", "shipped", "delivered", "cancelled", "refunded"] as const;
export type OrderEmailKind = (typeof ORDER_EMAIL_KINDS)[number];

/** The email a staff status change sends, if any. Printing steps stay quiet. */
export function emailForStatus(to: OrderStatus): OrderEmailKind | null {
  return to === "shipped" || to === "delivered" || to === "cancelled" ? to : null;
}

export type OrderEmailData = {
  id: string;
  number: number;
  locale: string;
  customerName: string;
  paymentMethod: "cod" | "card" | "wallet";
  paymentStatus: PaymentStatus;
  total: number;
  items: { name: { en: string; ar: string }; size: string; color: string; qty: number; unitPrice: number }[];
};

export type OrderEmail = { subject: string; html: string; text: string };

const MESSAGES = { en, ar };

// Email clients ignore our CSS, so the brand colours are inlined (same values as the @theme tokens).
const BRAND = { blue: "#2403B8", pink: "#F60883", yellow: "#FFBF03", ink: "#000000", paper: "#FFFFFF", muted: "#55555F" };

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function fill(template: string, vars: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function buildOrderEmail(kind: OrderEmailKind, order: OrderEmailData, siteUrl: string): OrderEmail {
  const locale = order.locale === "en" ? "en" : "ar";
  const m = MESSAGES[locale];
  const e = m.email;
  const total = formatPrice(order.total, locale);
  const vars = { number: order.number, total, name: order.customerName };
  const orderUrl = `${siteUrl.replace(/\/$/, "")}/${locale}/order/${order.id}`;
  const online = order.paymentMethod !== "cod";

  const paragraphs: string[] = [e[kind].body];
  if (kind === "placed") paragraphs.push(online ? e.placed.paid : e.placed.cod);
  if (kind === "shipped" && !online) paragraphs.push(e.shipped.cod);
  if (kind === "cancelled" && order.paymentStatus === "refunded") paragraphs.push(e.cancelled.refund);

  // The order contents go in the "we got it" email; later emails just link to the order.
  const items =
    kind === "placed"
      ? order.items.map((i) =>
          fill(e.item, {
            name: i.name[locale],
            size: sizeLabel(i.size)[locale],
            color: (m.product.colors as Record<string, string>)[i.color] ?? i.color,
            qty: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en").format(i.qty),
          }),
        )
      : [];

  const subject = fill(e[kind].subject, vars);
  const greeting = fill(e.greeting, vars);
  const body = paragraphs.map((p) => fill(p, vars));

  const text = [
    greeting,
    "",
    ...body,
    ...(items.length ? ["", ...items.map((i) => `- ${i}`), `${e.total}: ${total}`] : []),
    "",
    `${e.viewOrder}: ${orderUrl}`,
    "",
    e.footer,
  ].join("\n");

  const dir = locale === "ar" ? "rtl" : "ltr";
  const font = locale === "ar" ? "Cairo, Tahoma, Arial, sans-serif" : "Nunito, Helvetica, Arial, sans-serif";
  const p = (s: string) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5">${escapeHtml(s)}</p>`;
  const itemRows = items.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;border-top:2px solid ${BRAND.ink}">` +
      items.map((i) => `<tr><td style="padding:8px 0;font-size:15px;border-bottom:1px solid #ddd">${escapeHtml(i)}</td></tr>`).join("") +
      `<tr><td style="padding:10px 0;font-size:16px;font-weight:bold">${escapeHtml(e.total)}: <span style="color:${BRAND.pink}">${escapeHtml(total)}</span></td></tr></table>`
    : "";

  const html = `<!doctype html>
<html lang="${locale}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.yellow}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.yellow}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}" style="max-width:560px;background:${BRAND.paper};border:3px solid ${BRAND.ink};border-radius:20px;box-shadow:4px 4px 0 ${BRAND.ink};font-family:${font};color:${BRAND.ink};text-align:${locale === "ar" ? "right" : "left"}">
<tr><td style="background:${BRAND.blue};border-radius:17px 17px 0 0;padding:18px 24px;color:${BRAND.paper};font-size:26px;font-weight:bold;font-family:Fredoka,Helvetica,Arial,sans-serif">BeYours</td></tr>
<tr><td style="padding:24px">
${p(greeting)}
${body.map(p).join("\n")}
${itemRows}
<a href="${escapeHtml(orderUrl)}" style="display:inline-block;background:${BRAND.pink};color:${BRAND.paper};border:3px solid ${BRAND.ink};border-radius:999px;padding:10px 22px;font-size:16px;font-weight:bold;text-decoration:none">${escapeHtml(e.viewOrder)}</a>
</td></tr>
<tr><td style="padding:0 24px 20px;font-size:13px;color:${BRAND.muted}">${escapeHtml(e.footer)}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;

  return { subject, html, text };
}
