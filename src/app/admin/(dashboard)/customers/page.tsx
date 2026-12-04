import Link from "next/link";
import { CUSTOMER_TABS, filterCustomers, parseCustomerTab, type CustomerTab } from "@/lib/admin-customers";
import { SHOP_TIME_ZONE } from "@/lib/admin-overview";
import { cn } from "@/lib/cn";
import { formatPrice } from "@/lib/price";
import { CUSTOMER_ORDER_LIMIT, listCustomers } from "@/server/admin-customers";

export const dynamic = "force-dynamic";

const TAB_LABELS: Record<CustomerTab, string> = { all: "All", accounts: "With account", guests: "Guests" };
const SHOWN = 200;
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: SHOP_TIME_ZONE });

type Props = { searchParams: Promise<{ q?: string; tab?: string }> };

const href = (tab: CustomerTab, q: string) => {
  const p = new URLSearchParams();
  if (tab !== "all") p.set("tab", tab);
  if (q) p.set("q", q);
  const s = p.toString();
  return s ? `/admin/customers?${s}` : "/admin/customers";
};

/** Admin → Customers: accounts and guest buyers with what they ordered and spent. */
export default async function AdminCustomers({ searchParams }: Props) {
  const { q: rawQ, tab: rawTab } = await searchParams;
  const q = (rawQ ?? "").slice(0, 100).trim();
  const tab = parseCustomerTab(rawTab);
  const { rows, capped } = await listCustomers();
  const counts = Object.fromEntries(CUSTOMER_TABS.map((t) => [t, filterCustomers(rows, q, t).length])) as Record<CustomerTab, number>;
  const found = filterCustomers(rows, q, tab);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-4xl font-bold">Customers</h1>
        <p className="text-muted">Accounts, and guests grouped by phone number. Spent counts cash on delivery orders and paid card / wallet orders, without cancelled or returned ones.</p>
      </div>

      <form action="/admin/customers" className="flex max-w-xl flex-wrap gap-2" role="search">
        {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
        <label htmlFor="q" className="sr-only">Search customers</label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Name, email or phone"
          className="min-w-0 flex-1 rounded-full border-2 border-ink bg-paper px-4 py-2 font-bold"
        />
        <button type="submit" className="rounded-full border-2 border-ink bg-brand-blue px-5 py-2 font-extrabold text-paper">Search</button>
        {q && <Link href={href(tab, "")} className="self-center font-bold underline">Clear</Link>}
      </form>

      <nav className="flex flex-wrap gap-2" aria-label="Customer type">
        {CUSTOMER_TABS.map((t) => (
          <Link
            key={t}
            href={href(t, q)}
            aria-current={t === tab ? "page" : undefined}
            className={cn("rounded-full border-2 border-ink px-4 py-1.5 font-extrabold", t === tab ? "bg-brand-blue text-paper" : "bg-paper")}
          >
            {TAB_LABELS[t]} <span className="opacity-70">{counts[t]}</span>
          </Link>
        ))}
      </nav>

      {found.length === 0 ? (
        <p className="rounded-2xl border-2 border-line bg-paper p-6 text-muted">{q ? `No customers match “${q}”.` : "No customers here yet."}</p>
      ) : (
        <div className="rounded-2xl border-2 border-line bg-paper">
          <div className="hidden grid-cols-[2fr_2fr_0.8fr_1fr_1fr] gap-3 rounded-t-2xl bg-mist px-4 py-2.5 text-sm font-extrabold md:grid" aria-hidden="true">
            <span>Customer</span>
            <span>Contact</span>
            <span>Orders</span>
            <span>Spent</span>
            <span>Last order</span>
          </div>
          <ul>
            {found.slice(0, SHOWN).map((c) => (
              <li key={c.key} className="grid gap-1 border-t-2 border-line px-4 py-3 text-sm first:border-t-0 md:grid-cols-[2fr_2fr_0.8fr_1fr_1fr] md:items-center md:gap-3">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <Link href={`/admin/customers/${c.key}`} dir="auto" className="truncate font-extrabold underline">
                    {c.name ?? c.email ?? c.phones[0] ?? "No name yet"}
                  </Link>
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-extrabold", c.kind === "guest" ? "bg-mist" : c.staff ? "bg-brand-yellow" : "bg-brand-lime")}>
                    {c.kind === "guest" ? "Guest" : c.staff ? "Staff" : "Account"}
                  </span>
                </span>
                <span className="flex min-w-0 flex-col text-muted">
                  {c.email && <span className="truncate">{c.email}</span>}
                  {c.phones.length > 0 && (
                    <span dir="ltr" className="w-fit">
                      {c.phones[0]}
                      {c.phones.length > 1 && ` +${c.phones.length - 1}`}
                    </span>
                  )}
                </span>
                <span>
                  <span className="md:hidden">Orders: </span>
                  <b>{c.orders}</b>
                  {c.orders > c.paidOrders && <span className="text-muted"> ({c.paidOrders} counted)</span>}
                </span>
                <span>
                  <span className="md:hidden">Spent: </span>
                  <b>{formatPrice(c.spent, "en")}</b>
                </span>
                <span className="text-muted">
                  {c.lastOrderAt ? date.format(new Date(c.lastOrderAt)) : c.joinedAt ? `Joined ${date.format(new Date(c.joinedAt))}` : "—"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {found.length > SHOWN && <p className="text-sm font-bold text-muted">Showing the first {SHOWN} of {found.length}. Search to find someone else.</p>}
      {capped && <p className="text-sm font-bold text-muted">Totals use the latest {CUSTOMER_ORDER_LIMIT.toLocaleString("en")} orders.</p>}
    </div>
  );
}
