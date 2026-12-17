import Link from "next/link";
import { Card, CardTitle } from "@/components/ui/card";

export default function NotFound() {
  return (
    <Card className="mx-auto flex w-full max-w-md flex-col gap-3">
      <CardTitle>Page introuvable</CardTitle>
      <Link href="/">Retour à l'accueil</Link>
    </Card>
  );
}
