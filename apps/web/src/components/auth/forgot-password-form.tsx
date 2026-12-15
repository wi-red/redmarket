"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SecureForm } from "@/components/ui/secure-form";
import { authClient } from "@/lib/auth-client";
import { MESSAGES } from "@/lib/messages";
import { emailSchema, firstError } from "@/lib/validation";
import { StatusAlert } from "./status-alert";
import { useFormState } from "./use-form-state";

export function ForgotPasswordForm() {
  const { status, setStatus, pending, setPending } = useFormState();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = emailSchema.safeParse(new FormData(event.currentTarget).get("email"));
    if (!email.success) return setStatus({ kind: "error", message: firstError(email) });
    setPending(true);
    const { error } = await authClient.requestPasswordReset({
      email: email.data,
      redirectTo: "/reinitialisation",
    });
    setPending(false);
    if (error && (error.status === 429 || error.status === 503)) {
      return setStatus({
        kind: "error",
        message: error.status === 429 ? MESSAGES.tooManyRequests : MESSAGES.unavailable,
      });
    }
    setStatus({ kind: "success", message: MESSAGES.resetRequested });
  }

  return (
    <SecureForm onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field id="email" label="Email" type="email" autoComplete="email" required maxLength={254} />
      <StatusAlert status={status} />
      <Button type="submit" disabled={pending}>
        Envoyer le lien
      </Button>
      <Link href="/connexion" className="text-sm">
        Retour à la connexion
      </Link>
    </SecureForm>
  );
}
