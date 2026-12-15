"use client";

import type { FormEvent } from "react";
import { StatusAlert } from "@/components/auth/status-alert";
import { useFormState } from "@/components/auth/use-form-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SecureForm } from "@/components/ui/secure-form";
import { authClient } from "@/lib/auth-client";
import { MESSAGES, messageForStatus } from "@/lib/messages";
import { emailSchema, firstError } from "@/lib/validation";

export function ChangeEmailForm() {
  const { status, setStatus, pending, setPending } = useFormState();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = emailSchema.safeParse(new FormData(form).get("newEmail"));
    if (!email.success) return setStatus({ kind: "error", message: firstError(email) });
    setPending(true);
    const { error } = await authClient.changeEmail({
      newEmail: email.data,
      callbackURL: "/compte",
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
      message:
        "Un email d'approbation est envoyé à votre adresse actuelle. Le changement sera effectif après confirmation.",
    });
  }

  return (
    <SecureForm onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field
        id="newEmail"
        label="Nouvelle adresse"
        type="email"
        autoComplete="email"
        required
        maxLength={254}
      />
      <StatusAlert status={status} />
      <Button type="submit" disabled={pending}>
        Changer d'email
      </Button>
    </SecureForm>
  );
}
