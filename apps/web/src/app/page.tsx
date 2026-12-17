import Link from "next/link";
import { DealsList } from "@/components/catalog/deals-list";
import { Card } from "@/components/ui/card";
import { SearchForm } from "@/components/ui/search-form";
import { CATEGORIES } from "@/lib/catalog";

export default function Page() {
  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col items-center gap-5 py-6 text-center">
        <h1 className="text-3xl font-bold text-zinc-50">Comparateur de prix de composants PC</h1>
        <p className="max-w-xl text-zinc-400">
          Les meilleurs prix chez les marchands français, avec l'historique sur 30 jours.
        </p>
        <div className="w-full max-w-2xl">
          <SearchForm size="large" />
        </div>
      </section>
      <section aria-labelledby="categories" className="flex flex-col gap-3">
        <h2 id="categories" className="text-lg font-semibold text-zinc-50">
          Catégories
        </h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {CATEGORIES.map((category) => (
            <li key={category.slug}>
              <Link href={`/recherche?categorie=${category.slug}`} className="block no-underline">
                <Card className="p-4 hover:border-zinc-600">
                  <p className="font-semibold text-zinc-50">{category.name}</p>
                  <p className="text-sm text-zinc-400">{category.description}</p>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="bons-plans" className="flex flex-col gap-3">
        <h2 id="bons-plans" className="text-lg font-semibold text-zinc-50">
          Derniers bons plans
        </h2>
        <DealsList />
      </section>
    </div>
  );
}
