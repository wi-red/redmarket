import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Compte supprimé" };

export default function Page() {
  return (
    <AuthShell title="Compte supprimé">
      <p className="text-sm text-zinc-300">
        Si le lien de confirmation était valide, votre compte et vos données ont été supprimés.
      </p>
      <Link href="/">Retour à l'accueil</Link>
    </AuthShell>
  );
}
