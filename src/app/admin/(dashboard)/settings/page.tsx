import Link from "next/link";
import { CustomPricesForm } from "@/components/admin/CustomPricesForm";
import { formatPrice } from "@/lib/price";
import { getCustomTeeOffer } from "@/server/custom-tee";
import { getStaff } from "@/server/session";
import { getShopSettings } from "@/server/shop-settings";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const card = "flex flex-col gap-4 rounded-2xl border-2 border-line bg-paper p-5";

export default async function AdminSettings() {
  const [staff, settings, offer, blank] = await Promise.all([
    getStaff(),
    getShopSettings(),
    getCustomTeeOffer(),
    createServiceClient().from("products").select("id, is_active").eq("is_blank", true).maybeSingle(),
  ]);
  const inStock = offer?.variants.filter((v) => v.stock > 0).length ?? 0;
  const checks = [
    { ok: !!blank.data?.is_active, text: "The blank tee is switched on (“Show in the shop” on its product page; it still never appears in the shop)" },
    { ok: (offer?.blankPrice ?? 0) > 0, text: `The blank tee has a price (now ${formatPrice(offer?.blankPrice ?? 0, "en")})` },
    { ok: settings.customPrintPrice !== null, text: "A print price is set below" },
    { ok: inStock > 0, text: `Blank tees in stock (${inStock} of ${offer?.variants.length ?? 0} colour and size combinations)` },
  ];
  const onSale = checks.every((c) => c.ok);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">Settings</h1>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-bold">Custom tees (Design Studio)</h2>
          <span className={`rounded-full border-2 border-ink px-3 py-0.5 text-sm font-extrabold ${onSale ? "bg-brand-lime" : "bg-mist"}`}>
            {onSale ? "On sale" : "Not on sale"}
          </span>
        </div>
        <p className="text-sm text-muted">
          A custom tee costs the blank tee price plus the print price. Customers see the total in the Studio; checkout prices it again from these
          settings. Every ordered design waits for the team&apos;s check before printing.
        </p>
        <ul className="flex flex-col gap-1 text-sm">
          {checks.map((c) => (
            <li key={c.text}>
              <span aria-hidden="true">{c.ok ? "✅" : "⬜️"}</span> {c.text}
            </li>
          ))}
        </ul>
        {blank.data && (
          <Link href={`/admin/products/${blank.data.id}`} className="w-fit font-bold text-brand-blue underline">
            Edit the blank tee: price, stock, on/off
          </Link>
        )}
        <CustomPricesForm printPrice={settings.customPrintPrice} secondSidePrice={settings.customSecondSidePrice} canEdit={staff?.role === "owner"} />
      </section>
    </div>
  );
}
