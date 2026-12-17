"use client";

import Link from "next/link";
import { Card } from "@/components/ui/card";
import { searchHref } from "@/lib/catalog";
import { useCategories } from "@/lib/use-categories";

export function CategoryGroups() {
  const categories = useCategories();
  if (categories.isPending) return <p className="text-sm text-zinc-400">Chargement…</p>;
  if (categories.isError) {
    return (
      <p className="text-sm text-zinc-400">Les catégories sont momentanément indisponibles.</p>
    );
  }
  const bySlug = new Map(categories.data.items.map((c) => [c.slug, c]));
  return (
    <div className="flex flex-col gap-6">
      {categories.data.groups.map((group) => (
        <section
          key={group.slug}
          aria-labelledby={`g-${group.slug}`}
          className="flex flex-col gap-2"
        >
          <h3 id={`g-${group.slug}`} className="text-sm font-semibold text-zinc-300">
            {group.name}
          </h3>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {group.categories.map((slug) => {
              const category = bySlug.get(slug);
              if (!category) return null;
              return (
                <li key={slug}>
                  <Link href={searchHref({ categorie: slug })} className="block no-underline">
                    <Card className="p-4 hover:border-zinc-600">
                      <p className="font-semibold text-zinc-50">{category.name}</p>
                      <p className="text-sm text-zinc-400">
                        {category.productCount} produit{category.productCount > 1 ? "s" : ""}
                      </p>
                    </Card>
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
