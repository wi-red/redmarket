"use client";

import type { FormEvent } from "react";
import { StatusAlert } from "@/components/auth/status-alert";
import { useFormState } from "@/components/auth/use-form-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SecureForm } from "@/components/ui/secure-form";
import { authClient } from "@/lib/auth-client";
import { MESSAGES, messageForStatus } from "@/lib/messages";
import { firstError, passwordSchema } from "@/lib/validation";

export function ChangePasswordForm() {
  const { status, setStatus, pending, setPending } = useFormState();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const current = String(data.get("currentPassword") ?? "");
    const next = passwordSchema.safeParse(data.get("newPassword"));
    if (!current) return setStatus({ kind: "error", message: "Mot de passe actuel requis" });
    if (!next.success) return setStatus({ kind: "error", message: firstError(next) });
    setPending(true);
    const { error } = await authClient.changePassword({
      currentPassword: current,
      newPassword: next.data,
      revokeOtherSessions: true,
    });
    setPending(false);
    if (error) {
      return setStatus({
        kind: "error",
        message: messageForStatus(error.status, MESSAGES.generic),
      });
    }
    form.reset();
    setStatus({
      kind: "success",
      message: "Mot de passe modifié. Vos autres sessions ont été fermées.",
    });
  }

  return (
    <SecureForm onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field
        id="currentPassword"
        label="Mot de passe actuel"
        type="password"
        autoComplete="current-password"
        required
        maxLength={128}
      />
      <Field
        id="newPassword"
        label="Nouveau mot de passe (12 caractères minimum)"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        maxLength={128}
      />
      <StatusAlert status={status} />
      <Button type="submit" disabled={pending}>
        Changer de mot de passe
      </Button>
    </SecureForm>
  );
}
