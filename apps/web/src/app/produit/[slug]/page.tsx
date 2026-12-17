import type { Metadata } from "next";
import { ProductView } from "@/components/catalog/product-view";

export const metadata: Metadata = { title: "Produit" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ProductView slug={slug} />;
}
