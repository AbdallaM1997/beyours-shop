import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductForm } from "@/components/admin/ProductForm";
import { ProductPhotos } from "@/components/admin/ProductPhotos";
import { StockGrid } from "@/components/admin/StockGrid";
import { getProductForAdmin } from "@/server/admin-catalog";
import { getStaff } from "@/server/session";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> };

export default async function EditProduct({ params, searchParams }: Props) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  const [product, staff] = await Promise.all([getProductForAdmin(id), getStaff()]);
  if (!product) notFound();
  const owner = staff?.role === "owner";

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <Link href="/admin/products" className="font-bold underline">← Products</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl font-bold">{product.name_en}</h1>
        <Link href={`/en/product/${product.slug}`} target="_blank" className="font-bold underline">View in shop ↗</Link>
      </div>
      {created && (
        <p role="status" className="rounded-2xl border-2 border-ink bg-brand-lime p-4 font-bold">
          Product created. Set the stock numbers, then tick “Show in the shop” when it&apos;s ready.
        </p>
      )}
      <ProductPhotos productId={product.id} name={product.name_en} initial={product.images} canEdit={owner} />
      <StockGrid productId={product.id} variants={product.product_variants} canEdit={owner || staff?.role === "fulfilment"} canAddColor={owner} />
      <ProductForm product={product} canEdit={owner} />
    </div>
  );
}
