"use server";

import { printPartsOf } from "@/lib/design";
import { isGarment } from "@/lib/garments";
import { areasOf } from "@/lib/tee-pattern";
import { checkoutSchema, fieldErrors, needsOnlinePayment, priceOrder, type CheckoutInput, type OrderDesign, type PricingVariant } from "@/lib/checkout";
import { createServiceClient } from "@/lib/supabase/server";
import { createPaymobCheckout, paymobConfig } from "./paymob";
import { notifyOrder } from "./order-notifications";
import { getFreeShippingFrom } from "./products";
import { getUser } from "./session";
import { siteUrl } from "./site-url";
import { currentVisitorId } from "./visitor";

/**
 * The saved designs in the cart that belong to this customer (or this browser, for guests),
 * with their colour, size and number of printed sides. Others' designs are left out.
 */
async function loadOrderDesigns(db: ReturnType<typeof createServiceClient>, ids: string[], userId: string | null): Promise<Map<string, OrderDesign>> {
  if (ids.length === 0) return new Map();
  const visitorId = await currentVisitorId();
  const { data } = await db.from("designs").select("id, owner_id, visitor_id, saved_at, garment, color, size, print_paths").in("id", ids);
  const mine = (data ?? []).filter(
    (d) => d.saved_at && d.color && d.size && ((userId && d.owner_id === userId) || (visitorId && d.visitor_id === visitorId)),
  );
  return new Map(mine.map((d) => [d.id, { garment: isGarment(d.garment) ? d.garment : "tee", color: d.color, size: d.size, sides: areasOf(printPartsOf(d.print_paths as Record<string, string> | null)) }]));
}

export type PlaceOrderResult =
  | { ok: true; orderId: string; redirectUrl?: string }
  | { ok: false; error: "invalid"; fields: Record<string, string> }
  | { ok: false; error: "unavailable" | "outOfStock"; variantId: string }
  | { ok: false; error: "onlineOnly" | "paymentUnavailable" | "notConfigured" | "generic" };

/**
 * Place an order from the checkout form. Everything the browser sends is re-validated, prices and
 * shipping come from the database, and stock is reserved atomically by the place_order function.
 * Cash on delivery returns the order id; card / wallet also return Paymob's checkout URL.
 */
export async function placeOrder(input: CheckoutInput): Promise<PlaceOrderResult> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fields: fieldErrors(parsed.error) };
  const d = parsed.data;
  if (d.paymentMethod === "cod" && needsOnlinePayment(d.items)) return { ok: false, error: "onlineOnly" };

  if (!process.env.SUPABASE_SECRET_KEY) {
    console.error("placeOrder: SUPABASE_SECRET_KEY is not set");
    return { ok: false, error: "notConfigured" };
  }
  if (d.paymentMethod !== "cod" && !paymobConfig(d.paymentMethod)) return { ok: false, error: "paymentUnavailable" };

  const db = createServiceClient();
  const designIds = [...new Set(d.items.flatMap((i) => (i.designId ? [i.designId] : [])))];
  const [{ data: zone }, { data: variants, error: variantsError }, user, { data: settings }, freeShippingFrom] = await Promise.all([
    db.from("shipping_zones").select("id, fee, governorate_en, governorate_ar").eq("id", d.zoneId).maybeSingle(),
    db
      .from("product_variants")
      .select("id, stock, age_size, color, product:products(name_en, name_ar, base_price, is_active, is_blank, blank_garment)")
      .in("id", d.items.map((i) => i.variantId))
      .returns<PricingVariant[]>(),
    getUser(),
    db.from("shop_settings").select("custom_print_price, custom_second_side_price, custom_sleeve_price").eq("id", 1).maybeSingle(),
    getFreeShippingFrom(),
  ]);
  if (!zone) return { ok: false, error: "invalid", fields: { zoneId: "invalid" } };
  if (variantsError) {
    console.error("placeOrder: loading variants failed", variantsError.message);
    return { ok: false, error: "generic" };
  }

  const designs = await loadOrderDesigns(db, designIds, user?.id ?? null);
  const priced = priceOrder(d.items, variants ?? [], zone.fee, {
    designs,
    prices: {
      printPrice: settings?.custom_print_price ?? null,
      secondSidePrice: settings?.custom_second_side_price ?? 0,
      sleevePrice: settings?.custom_sleeve_price ?? null,
    },
  }, freeShippingFrom);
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
      p_items: priced.lines.map((l) => ({
        variant_id: l.variantId,
        qty: l.qty,
        unit_price: l.unitPrice,
        custom_print_price: l.customPrint,
        design_id: l.designId ?? "",
      })),
    })
    .single<{ id: string; number: number }>();

  if (error || !placed) {
    const outOfStock = error?.message.match(/out_of_stock:([0-9a-f-]{36})/);
    if (outOfStock) return { ok: false, error: "outOfStock", variantId: outOfStock[1] };
    console.error("placeOrder: place_order failed", error?.message);
    return { ok: false, error: "generic" };
  }

  if (d.paymentMethod === "cod") {
    await notifyOrder(placed.id, "placed");
    return { ok: true, orderId: placed.id };
  }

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
      baseUrl: await siteUrl(),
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
