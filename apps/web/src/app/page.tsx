import { CategoryGroups } from "@/components/catalog/category-groups";
import { DealsList } from "@/components/catalog/deals-list";
import { SearchForm } from "@/components/ui/search-form";

export default function Page() {
  return (
    <div className="flex flex-col gap-12">
      <section className="flex max-w-3xl flex-col gap-5 pt-4">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight font-stretch-condensed sm:text-6xl">
          Comparez le prix des composants PC avant d'acheter
        </h1>
        <p className="max-w-[60ch] text-lg text-muted">
          Cartes graphiques, processeurs, SSD et plus : le meilleur prix chez les marchands
          français, l'historique sur 30 jours et les bons plans du moment.
        </p>
        <SearchForm size="large" />
      </section>
      <section aria-labelledby="categories" className="flex flex-col gap-4">
        <h2 id="categories" className="font-display text-2xl font-extrabold tracking-tight">
          Catégories
        </h2>
        <CategoryGroups />
      </section>
      <section aria-labelledby="bons-plans" className="flex flex-col gap-4">
        <h2 id="bons-plans" className="font-display text-2xl font-extrabold tracking-tight">
          Derniers bons plans
        </h2>
        <DealsList />
      </section>
    </div>
  );
}
