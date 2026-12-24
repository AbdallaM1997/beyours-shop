import "server-only";
import { randomUUID } from "node:crypto";
import {
  garmentOf,
  checkScene,
  DAILY_SAVE_IP_LIMIT,
  DAILY_SAVE_LIMIT,
  expiredDesigns,
  planDesignFiles,
  PRINT_BUCKET,
  printPartsOf,
  resolveScene,
  UNFINISHED_KEEP_HOURS,
  UPLOADS_BUCKET,
  type AssetType,
  type DesignScene,
  type FileRole,
  type SceneProblem,
} from "@/lib/design";
import { readPngSize } from "@/lib/png";
import type { TeeColor } from "@/lib/products";
import { placementPx, type PrintPart } from "@/lib/tee-pattern";
import { createServiceClient } from "@/lib/supabase/server";
import { getUser } from "@/server/session";
import { currentVisitorId, type Who } from "@/server/visitor";

/** Signed URLs for previews and layer pictures last an hour. */
const SIGNED_URL_SECONDS = 60 * 60;
const DAY_MS = 24 * 60 * 60 * 1000;

type Owner = { owner_id: string | null; visitor_id: string | null };
const ownedBy = (row: Owner, who: { userId: string | null; visitorId: string | null }) =>
  (!!row.owner_id && row.owner_id === who.userId) || (!!row.visitor_id && row.visitor_id === who.visitorId);

export type StartInput = { color: TeeColor; size: string; printParts: PrintPart[]; assets: AssetType[] };
export type SignedUpload = { bucket: string; path: string; token: string; role: FileRole; part?: PrintPart; index?: number };
export type StartResult = { ok: true; id: string; uploads: SignedUpload[] } | { ok: false; reason: "rate_limited" | "error" };

/**
 * Step 1 of saving: check the daily limit, create the design row and hand back one signed upload
 * URL per file. The browser uploads straight to Storage (print files are too big for a request body).
 */
export async function startDesign(who: Who, input: StartInput): Promise<StartResult> {
  const db = createServiceClient();
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const count = () => db.from("designs").select("id", { count: "exact", head: true }).gte("created_at", since);
  const [mine, ip] = await Promise.all([
    who.userId ? count().eq("owner_id", who.userId) : count().eq("visitor_id", who.visitorId),
    count().eq("ip_hash", who.ipHash),
  ]);
  if ((mine.count ?? 0) >= DAILY_SAVE_LIMIT || (ip.count ?? 0) >= DAILY_SAVE_IP_LIMIT) return { ok: false, reason: "rate_limited" };

  const id = randomUUID();
  const files = planDesignFiles(id, input.printParts, input.assets);
  const { error } = await db.from("designs").insert({
    id,
    owner_id: who.userId,
    visitor_id: who.visitorId,
    ip_hash: who.ipHash,
    color: input.color,
    size: input.size,
    canvas_json: {},
    print_paths: Object.fromEntries(files.filter((f) => f.role === "print").map((f) => [f.part, f.path])),
    preview_path: files.find((f) => f.role === "preview")!.path,
    asset_paths: files.filter((f) => f.role === "asset").map((f) => f.path),
  });
  if (error) {
    console.error("design insert failed", error.message);
    return { ok: false, reason: "error" };
  }

  const signed = await Promise.all(files.map((f) => db.storage.from(f.bucket).createSignedUploadUrl(f.path)));
  const failed = signed.find((s) => s.error || !s.data);
  if (failed) {
    console.error("signed upload URL failed", failed.error?.message);
    await db.from("designs").delete().eq("id", id);
    return { ok: false, reason: "error" };
  }
  return {
    ok: true,
    id,
    uploads: files.map((f, n) => ({ bucket: f.bucket, path: f.path, token: signed[n].data!.token, role: f.role, part: f.part, index: f.index })),
  };
}

/** First bytes of a stored file (enough for the PNG header), without downloading all of it. */
async function readHead(bucket: string, path: string, bytes = 64): Promise<Uint8Array | null> {
  const { data } = await createServiceClient().storage.from(bucket).createSignedUrl(path, 60);
  if (!data) return null;
  const res = await fetch(data.signedUrl, { headers: { Range: `bytes=0-${bytes - 1}` }, cache: "no-store" });
  if (!res.ok || !res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    // A 206 reply is just the range: read it to the end. If the whole file came instead (200),
    // stop early. Don't await the cancel: inside Next's server it may never settle.
    if (res.status !== 206 && size >= bytes) {
      void reader.cancel().catch(() => undefined);
      break;
    }
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Sizes of the files stored under a folder, by full path. */
async function storedSizes(bucket: string, folder: string): Promise<Map<string, number>> {
  const { data } = await createServiceClient().storage.from(bucket).list(folder, { limit: 100 });
  return new Map((data ?? []).filter((f) => f.id).map((f) => [`${folder}/${f.name}`, Number(f.metadata?.size ?? 0)]));
}

export type FinishResult = { ok: true } | { ok: false; reason: SceneProblem | "not_found" | "missing_file" | "bad_print" };

/**
 * Step 2 of saving: check the scene (a print placement on its part for every print file), that
 * every planned file arrived and that each print file is exactly its placement's size in pixels,
 * then mark the design saved.
 */
export async function finishDesign(who: Who, id: string, rawScene: unknown): Promise<FinishResult> {
  const db = createServiceClient();
  const { data: row } = await db
    .from("designs")
    .select("id, owner_id, visitor_id, saved_at, size, print_paths, preview_path, asset_paths")
    .eq("id", id)
    .maybeSingle();
  if (!row || row.saved_at || !ownedBy(row, who)) return { ok: false, reason: "not_found" };

  const printPaths = (row.print_paths ?? {}) as Partial<Record<PrintPart, string>>;
  const printParts = printPartsOf(printPaths);
  const assets: string[] = row.asset_paths ?? [];
  const check = checkScene(rawScene, assets.length, printParts, row.size);
  if (!check.ok) return { ok: false, reason: check.problem };

  const [prints, uploads, assetFiles] = await Promise.all([
    storedSizes(PRINT_BUCKET, id),
    storedSizes(UPLOADS_BUCKET, id),
    assets.length ? storedSizes(UPLOADS_BUCKET, `${id}/assets`) : Promise.resolve(new Map<string, number>()),
  ]);
  const present = (m: Map<string, number>, path: string) => (m.get(path) ?? 0) > 0;
  const allThere =
    printParts.every((p) => present(prints, printPaths[p]!)) && present(uploads, row.preview_path) && assets.every((p) => present(assetFiles, p));
  if (!allThere) return { ok: false, reason: "missing_file" };

  for (const p of printParts) {
    const head = await readHead(PRINT_BUCKET, printPaths[p]!);
    const size = head && readPngSize(head);
    const want = placementPx(check.scene.prints![p]!);
    if (!size || size.width !== want.width || size.height !== want.height) return { ok: false, reason: "bad_print" };
  }

  const { error } = await db.from("designs").update({ canvas_json: check.scene, garment: garmentOf(check.scene), saved_at: new Date().toISOString() }).eq("id", id);
  if (error) {
    console.error("design finish failed", error.message);
    return { ok: false, reason: "not_found" };
  }
  return { ok: true };
}

/** Who is looking, without creating a visitor cookie (for Server Components). */
async function viewer() {
  const [user, visitorId] = await Promise.all([getUser(), currentVisitorId()]);
  return { userId: user?.id ?? null, visitorId };
}

export type EditableDesign = { id: string; color: TeeColor; size: string; scene: DesignScene; previewUrl: string | null };

/** A saved design of this customer or browser, with signed picture URLs, to reopen in the Studio. */
export async function getDesignForEditing(id: string): Promise<EditableDesign | null> {
  if (!process.env.SUPABASE_SECRET_KEY || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = createServiceClient();
  const { data: row } = await db
    .from("designs")
    .select("id, owner_id, visitor_id, saved_at, color, size, canvas_json, asset_paths, preview_path")
    .eq("id", id)
    .maybeSingle();
  if (!row?.saved_at || !ownedBy(row, await viewer())) return null;

  const assets: string[] = row.asset_paths ?? [];
  const paths = row.preview_path ? [...assets, row.preview_path] : assets;
  const { data } = paths.length ? await db.storage.from(UPLOADS_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS) : { data: [] };
  const url = (p: string) => data?.find((d) => d.path === p)?.signedUrl ?? "";
  return {
    id: row.id,
    color: row.color as TeeColor,
    size: row.size,
    scene: resolveScene(row.canvas_json as DesignScene, assets.map(url)),
    previewUrl: row.preview_path ? url(row.preview_path) || null : null,
  };
}

export type DesignSummary = { id: string; createdAt: string; color: TeeColor; size: string; previewUrl: string | null; status: string };

/** The signed-in customer's saved designs, newest first, for the account page. */
export async function listMyDesigns(limit = 24): Promise<DesignSummary[]> {
  const user = await getUser();
  if (!user || !process.env.SUPABASE_SECRET_KEY) return [];
  const db = createServiceClient();
  const { data: rows } = await db
    .from("designs")
    .select("id, created_at, color, size, preview_path, status")
    .eq("owner_id", user.id)
    .not("saved_at", "is", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!rows?.length) return [];
  const paths = rows.map((r) => r.preview_path).filter((p): p is string => !!p);
  const { data: signed } = await db.storage.from(UPLOADS_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    color: r.color as TeeColor,
    size: r.size,
    status: r.status,
    previewUrl: signed?.find((s) => s.path === r.preview_path)?.signedUrl ?? null,
  }));
}

/**
 * Daily clean-up (Vercel cron): delete unfinished uploads after a day and drafts no order uses
 * after 30 days, files first, then the rows.
 */
export async function cleanupDesigns(now = new Date()): Promise<{ removed: number }> {
  const db = createServiceClient();
  const before = new Date(now.getTime() - UNFINISHED_KEEP_HOURS * 3600_000).toISOString();
  const { data: rows, error } = await db
    .from("designs")
    .select("id, created_at, saved_at, status, print_paths, preview_path, asset_paths")
    .eq("status", "draft")
    .lt("created_at", before)
    .order("created_at")
    .limit(500);
  if (error) throw new Error(`design clean-up: ${error.message}`);
  if (!rows?.length) return { removed: 0 };

  const { data: used } = await db.from("order_items").select("design_id").in("design_id", rows.map((r) => r.id));
  const expired = new Set(expiredDesigns(rows, new Set((used ?? []).map((u) => u.design_id as string)), now));
  const doomed = rows.filter((r) => expired.has(r.id));
  if (!doomed.length) return { removed: 0 };

  const prints = doomed.flatMap((r) => Object.values((r.print_paths ?? {}) as Record<string, string>));
  const uploads = doomed.flatMap((r) => [r.preview_path, ...(r.asset_paths ?? [])].filter((p): p is string => !!p));
  for (const [bucket, paths] of [[PRINT_BUCKET, prints], [UPLOADS_BUCKET, uploads]] as const) {
    for (let i = 0; i < paths.length; i += 500) {
      const { error: rmError } = await db.storage.from(bucket).remove(paths.slice(i, i + 500));
      if (rmError) throw new Error(`design clean-up (${bucket}): ${rmError.message}`);
    }
  }
  const { error: delError } = await db.from("designs").delete().in("id", [...expired]);
  if (delError) throw new Error(`design clean-up rows: ${delError.message}`);
  return { removed: doomed.length };
}
