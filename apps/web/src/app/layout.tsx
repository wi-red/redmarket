import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { Providers } from "@/lib/query-client";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "RedMarket", template: "%s · RedMarket" },
  description: "Comparateur de prix de composants PC en temps réel.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html lang="fr" className="dark">
      <body className="min-h-dvh font-sans antialiased">
        <Providers>
          <SiteHeader />
          <main className="mx-auto w-full max-w-5xl px-4 py-10">{children}</main>
          <footer className="mx-auto flex max-w-5xl justify-center gap-4 px-4 pb-10 text-sm text-zinc-500">
            <a href="/confidentialite">Confidentialité</a>
            <a href="/mentions-legales">Mentions légales</a>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
