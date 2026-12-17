"use client";

import "./globals.css";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="fr">
      <body className="bg-ground text-ink">
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-3 p-6">
          <h1 className="text-2xl font-extrabold">Une erreur est survenue</h1>
          <p className="text-muted">Le site n'a pas pu s'afficher. Réessayez dans un instant.</p>
          <button
            type="button"
            className="h-11 rounded-xs bg-carmin px-4 font-semibold text-on-carmin"
            onClick={reset}
          >
            Réessayer
          </button>
        </main>
      </body>
    </html>
  );
}
