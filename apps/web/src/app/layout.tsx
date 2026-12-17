import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { body, display } from "@/lib/fonts";
import { Providers } from "@/lib/query-client";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "RedMarket", template: "%s · RedMarket" },
  description: "Comparateur de prix de composants PC en temps réel.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html lang="fr" className={`${display.variable} ${body.variable}`}>
      <body className="min-h-dvh bg-ground font-sans text-ink antialiased">
        <Providers>
          <a
            href="#contenu"
            className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:px-3 focus:py-2"
          >
            Aller au contenu
          </a>
          <SiteHeader />
          <main id="contenu" className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-6">
            {children}
          </main>
          <footer className="border-t border-line">
            <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted sm:px-6">
              <p>RedMarket compare les prix publics des marchands français.</p>
              <nav aria-label="Informations légales" className="flex gap-4">
                <Link href="/confidentialite" className="text-ink">
                  Confidentialité
                </Link>
                <Link href="/mentions-legales" className="text-ink">
                  Mentions légales
                </Link>
              </nav>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
