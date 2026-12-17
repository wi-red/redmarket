import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchView } from "@/components/catalog/search-view";

export const metadata: Metadata = { title: "Recherche" };

export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-400">Chargement…</p>}>
      <SearchView />
    </Suspense>
  );
}
