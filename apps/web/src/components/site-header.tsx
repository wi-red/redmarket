"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth-client";

export function SiteHeader() {
  const { data } = authClient.useSession();
  return (
    <header className="border-b border-zinc-800">
      <nav className="mx-auto flex max-w-md items-center justify-between px-4 py-3 text-sm">
        <Link href="/" className="text-base font-bold text-red-500 no-underline">
          RedMarket
        </Link>
        <div className="flex gap-4">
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
