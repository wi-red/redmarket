"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <Card className="mx-auto flex w-full max-w-md flex-col items-start gap-3 p-6">
      <h1 className="font-display text-2xl font-extrabold tracking-tight">
        Une erreur est survenue
      </h1>
      <p className="text-muted">La page n'a pas pu s'afficher. Réessayez dans un instant.</p>
      <Button variant="secondary" onClick={reset}>
        Réessayer
      </Button>
    </Card>
  );
}
