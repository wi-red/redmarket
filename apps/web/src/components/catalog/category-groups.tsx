"use client";

import Link from "next/link";
import { searchHref } from "@/lib/catalog";
import { useCategories } from "@/lib/use-categories";

export function CategoryGroups() {
  const categories = useCategories();
  if (categories.isPending) return <p className="text-sm text-muted">Chargement…</p>;
  if (categories.isError) {
    return <p className="text-sm text-muted">Les catégories sont momentanément indisponibles.</p>;
  }
  const bySlug = new Map(categories.data.items.map((c) => [c.slug, c]));
  return (
    <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
      {categories.data.groups.map((group) => (
        <section key={group.slug} aria-labelledby={`g-${group.slug}`}>
          <h3 id={`g-${group.slug}`} className="border-b-2 border-ink pb-1 font-display font-bold">
            {group.name}
          </h3>
          <ul>
            {group.categories.map((slug) => {
              const category = bySlug.get(slug);
              if (!category) return null;
              return (
                <li key={slug} className="border-b border-line">
                  <Link
                    href={searchHref({ categorie: slug })}
                    className="flex min-h-11 items-center justify-between gap-3 text-ink no-underline hover:underline"
                  >
                    <span>{category.name}</span>
                    <span className="text-sm text-muted tnum">
                      {category.productCount}
                      <span className="sr-only"> produits</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
