import Link from "next/link";
import { AddTeamMemberForm } from "@/components/admin/AddTeamMemberForm";
import { CustomPricesForm } from "@/components/admin/CustomPricesForm";
import { ShippingFeesForm } from "@/components/admin/ShippingFeesForm";
import { TeamRoleForm } from "@/components/admin/TeamRoleForm";
import { SHOP_TIME_ZONE } from "@/lib/admin-overview";
import { ROLE_INFO } from "@/lib/admin-settings";
import { formatPrice } from "@/lib/price";
import { listTeam } from "@/server/admin-team";
import { getCustomTeeOffer } from "@/server/custom-tee";
import { getFreeShippingFrom, listShippingZones } from "@/server/products";
import { getStaff } from "@/server/session";
import { getShopSettings } from "@/server/shop-settings";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const card = "flex flex-col gap-4 rounded-2xl border-2 border-line bg-paper p-5";
const signedIn = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: SHOP_TIME_ZONE });

export default async function AdminSettings() {
  const [staff, settings, offer, blank, zones, team, freeFrom] = await Promise.all([
    getStaff(),
    getShopSettings(),
    getCustomTeeOffer(),
    createServiceClient().from("products").select("id, is_active").eq("is_blank", true).eq("blank_garment", "tee").maybeSingle(),
    listShippingZones(),
    listTeam(),
    getFreeShippingFrom(),
  ]);
  const isOwner = staff?.role === "owner";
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
        <CustomPricesForm printPrice={settings.customPrintPrice} secondSidePrice={settings.customSecondSidePrice} sleevePrice={settings.customSleevePrice} canEdit={isOwner} />
      </section>

      <section className={card} aria-labelledby="shipping">
        <div>
          <h2 id="shipping" className="font-display text-2xl font-bold">Delivery fees</h2>
          <p className="text-sm text-muted">
            Per governorate. Checkout charges these and the{" "}
            <Link href="/en/shipping" className="underline">Shipping &amp; returns</Link> page lists them.{" "}
            {isOwner ? "Orders already placed keep their fee." : "Only the owner can change them."}
          </p>
        </div>
        {zones.length === 0 ? (
          <p className="text-muted">No governorates yet. Run the database seed to add them.</p>
        ) : (
          <ShippingFeesForm freeFrom={freeFrom} zones={[...zones].sort((a, b) => a.governorate.en.localeCompare(b.governorate.en))} canEdit={isOwner} />
        )}
      </section>

      <section className={card} aria-labelledby="team">
        <div>
          <h2 id="team" className="font-display text-2xl font-bold">Team</h2>
          <p className="text-sm text-muted">Who can open this admin. {isOwner ? "You can't change your own role; another owner can." : "Only the owner can change the team."}</p>
        </div>
        <ul className="flex flex-col">
          {team.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 border-t-2 border-line py-3 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-col text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <b className="break-all">{m.email ?? m.id}</b>
                  {m.id === staff?.id && <span className="rounded-full bg-mist px-2 py-0.5 text-xs font-extrabold">You</span>}
                </span>
                <span className="text-muted">
                  <span className="font-bold capitalize text-ink">{m.role}</span> · {ROLE_INFO[m.role]}
                </span>
                <span className="text-muted">{m.lastSignInAt ? `Last signed in ${signedIn.format(new Date(m.lastSignInAt))}` : "Hasn't signed in yet"}</span>
              </div>
              {isOwner && m.id !== staff?.id && <TeamRoleForm userId={m.id} email={m.email ?? m.id} role={m.role} />}
            </li>
          ))}
        </ul>
        {isOwner && (
          <div className="flex flex-col gap-3 rounded-xl bg-mist p-4">
            <h3 className="font-display text-xl font-bold">Add a team member</h3>
            <ol className="list-decimal ps-5 text-sm">
              <li>
                Supabase → <b>Authentication → Users → Add user → Create new user</b>: their email, a strong password, and tick <b>Auto Confirm User</b>.
                Give them the password in person or by phone. Use an email that isn&apos;t a customer login already: those sign in without a password.
              </li>
              <li>Add their email here with a role. They log in at /admin/login.</li>
            </ol>
            <AddTeamMemberForm />
          </div>
        )}
      </section>
    </div>
  );
}
