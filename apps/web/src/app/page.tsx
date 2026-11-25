import { Card, CardTitle } from "@/components/ui/card";

export default function Page() {
  return (
    <Card className="flex flex-col gap-3">
      <CardTitle>Comparateur de prix de composants PC</CardTitle>
      <p className="text-sm text-zinc-400">
        Bons plans, historique des prix et alertes d'achat. Les premières fonctionnalités arrivent
        avec la phase 2.
      </p>
    </Card>
  );
}
