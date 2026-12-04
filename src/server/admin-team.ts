import "server-only";
import type { StaffRole } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";

export type TeamMember = { id: string; email: string | null; name: string | null; role: StaffRole; lastSignInAt: string | null; since: string };

const ROLE_ORDER: Record<StaffRole, number> = { owner: 0, fulfilment: 1, designer: 2 };

/** Everyone with a staff role, owners first. Staff only (checked by the admin layout). */
export async function listTeam(): Promise<TeamMember[]> {
  if (!process.env.SUPABASE_SECRET_KEY) return [];
  const db = createServiceClient();
  const { data, error } = await db.from("profiles").select("id, name, role, created_at").neq("role", "customer");
  if (error) console.error("listTeam", error.message);
  const users = await Promise.all((data ?? []).map((p) => db.auth.admin.getUserById(p.id)));
  return (data ?? [])
    .map((p, i) => {
      const u = users[i].data.user;
      return { id: p.id, email: u?.email ?? null, name: p.name, role: p.role as StaffRole, lastSignInAt: u?.last_sign_in_at ?? null, since: p.created_at };
    })
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || (a.email ?? "").localeCompare(b.email ?? ""));
}

/** A Supabase Auth user by email (Auth pages at most 1,000 users at a time). */
export async function findUserIdByEmail(email: string): Promise<string | null> {
  const db = createServiceClient();
  const wanted = email.trim().toLowerCase();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("findUserIdByEmail", error.message);
      return null;
    }
    const hit = data.users.find((u) => u.email?.toLowerCase() === wanted);
    if (hit) return hit.id;
    if (data.users.length < 1000) return null;
  }
  return null;
}
