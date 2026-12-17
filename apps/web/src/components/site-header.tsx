"use client";

import Link from "next/link";
import { SearchForm } from "@/components/ui/search-form";
import { authClient } from "@/lib/auth-client";
import { PriceTagMark } from "./catalog/price-tag";

export function SiteHeader() {
  const { data } = authClient.useSession();
  return (
    <header className="border-b border-line bg-paper">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 font-display text-xl font-extrabold tracking-tight text-ink no-underline"
        >
          <PriceTagMark className="h-6 w-6 text-carmin" />
          RedMarket
        </Link>
        <div className="order-3 w-full sm:order-none sm:max-w-md sm:flex-1">
          <SearchForm />
        </div>
        <nav aria-label="Compte" className="ml-auto flex items-center gap-4 text-sm font-semibold">
          {data ? (
            <Link href="/compte" className="text-ink">
              Mon compte
            </Link>
          ) : (
            <>
              <Link href="/connexion" className="text-ink">
                Connexion
              </Link>
              <Link
                href="/inscription"
                className="rounded-xs border border-line-strong px-3 py-2 text-ink no-underline hover:bg-ground hover:no-underline"
              >
                Inscription
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
