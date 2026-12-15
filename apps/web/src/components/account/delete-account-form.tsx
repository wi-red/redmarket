"use client";

import type { FormEvent } from "react";
import { StatusAlert } from "@/components/auth/status-alert";
import { useFormState } from "@/components/auth/use-form-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SecureForm } from "@/components/ui/secure-form";
import { authClient } from "@/lib/auth-client";
import { MESSAGES, messageForStatus } from "@/lib/messages";

export function DeleteAccountForm() {
  const { status, setStatus, pending, setPending } = useFormState();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    setPending(true);
    const { error } = await authClient.deleteUser({
      ...(password ? { password } : {}),
      callbackURL: "/compte-supprime",
    });
    setPending(false);
    if (error) {
      return setStatus({
        kind: "error",
        message: messageForStatus(error.status, MESSAGES.generic),
      });
    }
    setStatus({
      kind: "success",
      message:
        "Un email de confirmation vous a été envoyé. La suppression est définitive après confirmation.",
    });
  }

  return (
    <SecureForm onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-zinc-400">
        La suppression efface votre compte et toutes vos données. Elle doit être confirmée par
        email.
      </p>
      <Field
        id="password"
        label="Mot de passe (si votre compte en a un)"
        type="password"
        autoComplete="current-password"
        maxLength={128}
      />
      <StatusAlert status={status} />
      <Button type="submit" variant="danger" disabled={pending}>
        Supprimer mon compte
      </Button>
    </SecureForm>
  );
}
