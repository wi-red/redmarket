"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SecureForm } from "@/components/ui/secure-form";
import { authClient } from "@/lib/auth-client";
import { MESSAGES, messageForStatus } from "@/lib/messages";
import { useUrlToken } from "@/lib/use-url-token";
import { emailSchema, firstError } from "@/lib/validation";
import { EmailTokenConfirm } from "./email-token-confirm";
import { StatusAlert } from "./status-alert";
import { useFormState } from "./use-form-state";

export function VerificationPanel() {
  const token = useUrlToken();
  const { status, setStatus, pending, setPending } = useFormState();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = emailSchema.safeParse(new FormData(event.currentTarget).get("email"));
    if (!email.success) return setStatus({ kind: "error", message: firstError(email) });
    setPending(true);
    const { error } = await authClient.sendVerificationEmail({
      email: email.data,
      callbackURL: "/verification",
    });
    setPending(false);
    if (error && (error.status === 429 || error.status === 503)) {
      return setStatus({
        kind: "error",
        message: messageForStatus(error.status, MESSAGES.generic),
      });
    }
    setStatus({ kind: "success", message: MESSAGES.verificationSent });
  }

  if (token === undefined) return null;
  if (token) return <EmailTokenConfirm action="Confirmer mon adresse email" token={token} />;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-zinc-300">
        Vérifiez votre boîte mail et ouvrez le lien de confirmation pour activer votre compte.
      </p>
      <SecureForm onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
        />
        <StatusAlert status={status} />
        <Button type="submit" variant="secondary" disabled={pending}>
          Renvoyer l'email
        </Button>
      </SecureForm>
      <Link href="/connexion">Se connecter</Link>
    </div>
  );
}
