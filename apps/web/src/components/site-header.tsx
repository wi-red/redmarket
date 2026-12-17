"use client";

import Link from "next/link";
import { SearchForm } from "@/components/ui/search-form";
import { authClient } from "@/lib/auth-client";

export function SiteHeader() {
  const { data } = authClient.useSession();
  return (
    <header className="border-b border-zinc-800">
      <nav className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-3 text-sm">
        <Link href="/" className="text-base font-bold text-red-500 no-underline">
          RedMarket
        </Link>
        <div className="hidden max-w-sm flex-1 sm:block">
          <SearchForm />
        </div>
        <div className="ml-auto flex gap-4">
          {data ? (
            <Link href="/compte">Mon compte</Link>
          ) : (
            <>
              <Link href="/connexion">Connexion</Link>
              <Link href="/inscription">Inscription</Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
