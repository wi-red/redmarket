"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SecureForm } from "@/components/ui/secure-form";
import { authClient } from "@/lib/auth-client";
import { MESSAGES, messageForStatus } from "@/lib/messages";
import { firstError, passwordSchema } from "@/lib/validation";
import { StatusAlert } from "./status-alert";
import { useFormState } from "./use-form-state";

export function ResetPasswordForm() {
  const params = useSearchParams();
  const [initial] = useState(() => ({ token: params.get("token"), error: params.get("error") }));
  const [token, setToken] = useState<string | null>(initial.token);
  const invalid = Boolean(initial.error) || !initial.token;
  const { status, setStatus, pending, setPending } = useFormState();

  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const password = passwordSchema.safeParse(new FormData(event.currentTarget).get("password"));
    if (!password.success) return setStatus({ kind: "error", message: firstError(password) });
    setPending(true);
    const { error } = await authClient.resetPassword({ newPassword: password.data, token });
    setPending(false);
    if (error) {
      return setStatus({
        kind: "error",
        message: messageForStatus(error.status, MESSAGES.resetFailed),
      });
    }
    setToken(null);
    setStatus({ kind: "success", message: "Mot de passe modifié. Vous pouvez vous connecter." });
  }

  if (invalid) return <Alert kind="error">{MESSAGES.resetFailed}</Alert>;
  if (status.kind === "success") {
    return (
      <div className="flex flex-col gap-4">
        <StatusAlert status={status} />
        <Link href="/connexion">Se connecter</Link>
      </div>
    );
  }
  return (
    <SecureForm onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field
        id="password"
        label="Nouveau mot de passe (12 caractères minimum)"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        maxLength={128}
      />
      <StatusAlert status={status} />
      <Button type="submit" disabled={pending || !token}>
        Changer le mot de passe
      </Button>
    </SecureForm>
  );
}
