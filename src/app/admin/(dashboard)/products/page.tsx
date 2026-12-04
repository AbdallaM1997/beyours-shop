import Image from "next/image";
import Link from "next/link";
import { TeeShape } from "@/components/ui/TeeShape";
import { colorToken } from "@/lib/products";
import { formatPrice } from "@/lib/price";
import { productImageUrl } from "@/lib/product-images";
import { listAllProducts } from "@/server/admin-catalog";
import { getStaff } from "@/server/session";

export const dynamic = "force-dynamic";

/** Low-stock warning threshold per size/colour. */
const LOW = 3;

export default async function AdminProducts() {
  const [products, staff] = await Promise.all([listAllProducts(), getStaff()]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl font-bold">Products</h1>
        {staff?.role === "owner" && (
          <Link href="/admin/products/new" className="rounded-full border-2 border-ink bg-brand-pink px-5 py-2 font-extrabold text-paper shadow-sticker">
            New product
          </Link>
        )}
      </div>

      {products.length === 0 ? (
        <p className="rounded-2xl border-2 border-line bg-paper p-6 text-muted">No products yet.</p>
      ) : (
        <ul className="grid gap-3">
          {products.map((p) => {
            const stock = p.product_variants.reduce((n, v) => n + v.stock, 0);
            const low = p.product_variants.filter((v) => v.stock <= LOW).length;
            return (
              <li key={p.id}>
                <Link href={`/admin/products/${p.id}`} className="flex flex-wrap items-center gap-4 rounded-2xl border-2 border-line bg-paper p-4 hover:border-ink">
                  <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-mist">
                    {p.images[0] && productImageUrl(p.images[0]) ? (
                      <Image src={productImageUrl(p.images[0])!} alt="" fill sizes="56px" className="object-cover" />
                    ) : (
                      <TeeShape color={colorToken(p.display_color)} className="absolute inset-[12%]" />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <b className="font-display text-lg">
                      {p.name_en}
                      {p.is_blank && <span className="ms-2 rounded bg-brand-pink px-1.5 align-middle font-sans text-xs text-paper">Studio blank · never listed</span>}
                    </b>
                    <span className="text-sm text-muted">
                      {p.category} · {formatPrice(p.base_price, "en")} · /{p.slug}
                    </span>
                  </span>
                  <span className="flex flex-col items-end text-sm">
                    <b>{stock} in stock</b>
                    {low > 0 && <span className="font-bold text-brand-pink">{low} sizes low or out</span>}
                  </span>
                  <span className={`rounded-full border-2 border-ink px-3 py-0.5 text-sm font-extrabold ${p.is_active ? "bg-brand-lime" : "bg-mist"}`}>
                    {p.is_active ? "Live" : "Hidden"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
