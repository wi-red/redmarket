import Link from "next/link";
import { Card } from "@/components/ui/card";

export default function NotFound() {
  return (
    <Card className="mx-auto flex w-full max-w-md flex-col gap-3 p-6">
      <h1 className="font-display text-2xl font-extrabold tracking-tight">Page introuvable</h1>
      <p className="text-muted">Cette adresse n'existe pas ou a changé.</p>
      <Link href="/">Retour à l'accueil</Link>
    </Card>
  );
}
