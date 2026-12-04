import Link from "next/link";
import { redirect } from "next/navigation";
import { ProductForm } from "@/components/admin/ProductForm";
import { getStaff } from "@/server/session";

export default async function NewProduct() {
  const staff = await getStaff();
  if (staff?.role !== "owner") redirect("/admin/products");
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <Link href="/admin/products" className="font-bold underline">← Products</Link>
      <h1 className="font-display text-4xl font-bold">New product</h1>
      <ProductForm canEdit />
    </div>
  );
}
