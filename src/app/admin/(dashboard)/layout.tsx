import { redirect } from "next/navigation";
import { staffSignOut } from "@/server/auth-actions";
import { getStaff } from "@/server/session";

const items = ["Overview", "Orders", "Custom designs", "Products", "Customers", "Settings"];

/** Every admin page: staff only (owner, fulfilment, designer). Customers and visitors go to /admin/login. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaff();
  if (!staff) redirect("/admin/login");

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col bg-brand-blue p-5">
        <p className="mb-8 font-display text-2xl font-bold text-paper">BeYours Admin</p>
        <ul className="flex flex-col gap-1.5">
          {items.map((i) => (
            <li key={i} className={`rounded-xl px-3.5 py-3 font-extrabold ${i === "Orders" ? "bg-paper text-ink" : "text-paper"}`}>{i}</li>
          ))}
        </ul>
        <div className="mt-auto flex flex-col gap-2 border-t-2 border-paper/30 pt-4 text-sm text-paper">
          <span className="truncate font-bold">{staff.email}</span>
          <span className="w-fit rounded-full bg-brand-yellow px-2.5 py-0.5 font-extrabold capitalize text-ink">{staff.role}</span>
          <form action={staffSignOut}>
            <button type="submit" className="font-bold underline">Log out</button>
          </form>
        </div>
      </aside>
      <main className="flex-1 p-7">{children}</main>
    </div>
  );
}
