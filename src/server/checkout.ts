"use server";

import { headers } from "next/headers";
import { checkoutSchema, fieldErrors, priceOrder, type CheckoutInput, type PricingVariant } from "@/lib/checkout";
import { createServiceClient } from "@/lib/supabase/server";
import { createPaymobCheckout, paymobConfig } from "./paymob";
import { getUser } from "./session";

export type PlaceOrderResult =
  | { ok: true; orderId: string; redirectUrl?: string }
  | { ok: false; error: "invalid"; fields: Record<string, string> }
  | { ok: false; error: "unavailable" | "outOfStock"; variantId: string }
  | { ok: false; error: "paymentUnavailable" | "notConfigured" | "generic" };

/** Public base URL for Paymob callbacks: NEXT_PUBLIC_SITE_URL in production, else this request's origin. */
async function baseUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Place an order from the checkout form. Everything the browser sends is re-validated, prices and
 * shipping come from the database, and stock is reserved atomically by the place_order function.
 * Cash on delivery returns the order id; card / wallet also return Paymob's checkout URL.
 */
export async function placeOrder(input: CheckoutInput): Promise<PlaceOrderResult> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fields: fieldErrors(parsed.error) };
  const d = parsed.data;

  if (!process.env.SUPABASE_SECRET_KEY) {
    console.error("placeOrder: SUPABASE_SECRET_KEY is not set");
    return { ok: false, error: "notConfigured" };
  }
  if (d.paymentMethod !== "cod" && !paymobConfig(d.paymentMethod)) return { ok: false, error: "paymentUnavailable" };

  const db = createServiceClient();
  const [{ data: zone }, { data: variants, error: variantsError }, user] = await Promise.all([
    db.from("shipping_zones").select("id, fee, governorate_en, governorate_ar").eq("id", d.zoneId).maybeSingle(),
    db
      .from("product_variants")
      .select("id, stock, age_size, color, product:products(name_en, name_ar, base_price, is_active)")
      .in("id", d.items.map((i) => i.variantId))
      .returns<PricingVariant[]>(),
    getUser(),
  ]);
  if (!zone) return { ok: false, error: "invalid", fields: { zoneId: "invalid" } };
  if (variantsError) {
    console.error("placeOrder: loading variants failed", variantsError.message);
    return { ok: false, error: "generic" };
  }

  const priced = priceOrder(d.items, variants ?? [], zone.fee);
  if (!priced.ok) return { ok: false, error: priced.error, variantId: priced.variantId };

  const address = {
    governorate: { en: zone.governorate_en, ar: zone.governorate_ar },
    city: d.city,
    street: d.street,
    building: d.building,
    floor: d.floor,
    apartment: d.apartment,
    landmark: d.landmark,
  };

  const { data: placed, error } = await db
    .rpc("place_order", {
      p_order: {
        customer_id: user?.id ?? "",
        payment_method: d.paymentMethod,
        subtotal: priced.subtotal,
        shipping_fee: priced.shippingFee,
        total: priced.total,
        customer_name: d.name,
        phone: d.phone,
        email: d.email ?? "",
        address,
        shipping_zone_id: zone.id,
        notes: d.notes ?? "",
        locale: d.locale,
      },
      p_items: priced.lines.map((l) => ({ variant_id: l.variantId, qty: l.qty, unit_price: l.unitPrice })),
    })
    .single<{ id: string; number: number }>();

  if (error || !placed) {
    const outOfStock = error?.message.match(/out_of_stock:([0-9a-f-]{36})/);
    if (outOfStock) return { ok: false, error: "outOfStock", variantId: outOfStock[1] };
    console.error("placeOrder: place_order failed", error?.message);
    return { ok: false, error: "generic" };
  }

  if (d.paymentMethod === "cod") return { ok: true, orderId: placed.id };

  try {
    const { url, paymobOrderId } = await createPaymobCheckout({
      method: d.paymentMethod,
      orderId: placed.id,
      orderNumber: placed.number,
      total: priced.total,
      shippingFee: priced.shippingFee,
      lines: priced.lines,
      customer: { name: d.name, email: d.email!, phone: d.phone },
      address: { ...address, governorate: zone.governorate_en },
      baseUrl: await baseUrl(),
    });
    await db.from("orders").update({ paymob_order_id: paymobOrderId }).eq("id", placed.id);
    return { ok: true, orderId: placed.id, redirectUrl: url };
  } catch {
    // Couldn't start the payment: release the stock and let the customer try again or pick COD.
    await db.from("orders").update({ payment_status: "failed" }).eq("id", placed.id);
    await db.rpc("cancel_order", { p_order_id: placed.id });
    return { ok: false, error: "paymentUnavailable" };
  }
}
