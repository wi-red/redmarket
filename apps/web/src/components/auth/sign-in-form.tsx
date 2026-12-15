"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SecureForm } from "@/components/ui/secure-form";
import { authClient } from "@/lib/auth-client";
import { MESSAGES, messageForStatus } from "@/lib/messages";
import { StatusAlert } from "./status-alert";
import { useFormState } from "./use-form-state";

export function SignInForm() {
  const router = useRouter();
  const { status, setStatus, pending, setPending } = useFormState();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    if (!email || !password) return setStatus({ kind: "error", message: MESSAGES.signInFailed });
    setPending(true);
    const { error } = await authClient.signIn.email({ email, password });
    setPending(false);
    if (error) {
      return setStatus({
        kind: "error",
        message: messageForStatus(error.status, MESSAGES.signInFailed),
      });
    }
    router.push("/compte");
    router.refresh();
  }

  return (
    <SecureForm onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field id="email" label="Email" type="email" autoComplete="email" required maxLength={254} />
      <Field
        id="password"
        label="Mot de passe"
        type="password"
        autoComplete="current-password"
        required
        maxLength={128}
      />
      <StatusAlert status={status} />
      <Button type="submit" disabled={pending}>
        Se connecter
      </Button>
      <div className="flex justify-between text-sm text-zinc-400">
        <Link href="/mot-de-passe-oublie">Mot de passe oublié</Link>
        <Link href="/inscription">Créer un compte</Link>
      </div>
    </SecureForm>
  );
}
