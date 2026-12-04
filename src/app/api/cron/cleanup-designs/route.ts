import { NextResponse } from "next/server";
import { cleanupDesigns } from "@/server/designs";

/**
 * Daily clean-up of saved designs no order uses (see vercel.json). Vercel Cron sends
 * "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !process.env.SUPABASE_SECRET_KEY) return NextResponse.json({ error: "not configured" }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await cleanupDesigns());
  } catch (err) {
    console.error("design clean-up failed", err);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
