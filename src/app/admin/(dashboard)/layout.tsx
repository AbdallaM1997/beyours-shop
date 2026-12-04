import { redirect } from "next/navigation";
import { AdminNav } from "@/components/admin/AdminNav";
import { staffSignOut } from "@/server/auth-actions";
import { getStaff } from "@/server/session";

/** Every admin page: staff only (owner, fulfilment, designer). Customers and visitors go to /admin/login. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaff();
  if (!staff) redirect("/admin/login");

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col bg-brand-blue p-5 md:w-60">
        <p className="mb-4 font-display md:mb-8 text-2xl font-bold text-paper">BeYours Admin</p>
        <AdminNav />
        <div className="mt-4 flex flex-col gap-2 border-t-2 md:mt-auto border-paper/30 pt-4 text-sm text-paper">
          <span className="truncate font-bold">{staff.email}</span>
          <span className="w-fit rounded-full bg-brand-yellow px-2.5 py-0.5 font-extrabold capitalize text-ink">{staff.role}</span>
          <form action={staffSignOut}>
            <button type="submit" className="font-bold underline">Log out</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-7">{children}</main>
    </div>
  );
}
