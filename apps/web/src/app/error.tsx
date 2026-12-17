"use client";

import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <Card className="mx-auto flex w-full max-w-md flex-col gap-3">
      <CardTitle>Une erreur est survenue</CardTitle>
      <Button variant="secondary" onClick={reset}>
        Réessayer
      </Button>
    </Card>
  );
}
