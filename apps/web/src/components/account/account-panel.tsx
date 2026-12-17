"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { authClient } from "@/lib/auth-client";
import { ChangeEmailForm } from "./change-email-form";
import { ChangePasswordForm } from "./change-password-form";
import { DeleteAccountForm } from "./delete-account-form";
import { ExportButton } from "./export-button";

export function AccountPanel() {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();

  useEffect(() => {
    if (!isPending && !data) router.replace("/connexion");
  }, [isPending, data, router]);

  async function signOut() {
    await authClient.signOut();
    router.push("/connexion");
    router.refresh();
  }

  if (isPending || !data) return <p className="text-sm text-zinc-400">Chargement…</p>;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <Card className="flex flex-col gap-3">
        <CardTitle>Mon compte</CardTitle>
        <p className="text-sm text-zinc-400">
          Connecté avec <span className="text-zinc-200">{data.user.email}</span>
        </p>
        <Button variant="secondary" onClick={signOut}>
          Se déconnecter
        </Button>
      </Card>
      <Card className="flex flex-col gap-4">
        <CardTitle>Changer d'email</CardTitle>
        <ChangeEmailForm />
      </Card>
      <Card className="flex flex-col gap-4">
        <CardTitle>Changer de mot de passe</CardTitle>
        <ChangePasswordForm />
      </Card>
      <Card className="flex flex-col gap-4">
        <CardTitle>Mes données</CardTitle>
        <ExportButton />
      </Card>
      <Card className="flex flex-col gap-4 border-red-900">
        <CardTitle>Supprimer mon compte</CardTitle>
        <DeleteAccountForm />
      </Card>
    </div>
  );
}
