"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SecureForm } from "@/components/ui/secure-form";
import { authClient } from "@/lib/auth-client";
import { MESSAGES, messageForStatus } from "@/lib/messages";
import { emailSchema, firstError, nameSchema, passwordSchema } from "@/lib/validation";
import { StatusAlert } from "./status-alert";
import { useFormState } from "./use-form-state";

export function SignUpForm() {
  const { status, setStatus, pending, setPending } = useFormState();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = nameSchema.safeParse(form.get("name"));
    const email = emailSchema.safeParse(form.get("email"));
    const password = passwordSchema.safeParse(form.get("password"));
    if (!name.success) return setStatus({ kind: "error", message: firstError(name) });
    if (!email.success) return setStatus({ kind: "error", message: firstError(email) });
    if (!password.success) return setStatus({ kind: "error", message: firstError(password) });
    if (form.get("accept") !== "on") {
      return setStatus({
        kind: "error",
        message: "Vous devez accepter la politique de confidentialité.",
      });
    }
    setPending(true);
    const { error } = await authClient.signUp.email({
      name: name.data,
      email: email.data,
      password: password.data,
      callbackURL: "/verification",
    });
    setPending(false);
    if (error) {
      const known = error.status === 429 || error.status === 503;
      return setStatus({
        kind: "error",
        message: known ? messageForStatus(error.status, MESSAGES.generic) : MESSAGES.generic,
      });
    }
    setStatus({ kind: "success", message: MESSAGES.signUpDone });
  }

  return (
    <SecureForm onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field id="name" label="Nom" autoComplete="nickname" required maxLength={50} />
      <Field id="email" label="Email" type="email" autoComplete="email" required maxLength={254} />
      <Field
        id="password"
        label="Mot de passe (12 caractères minimum)"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        maxLength={128}
      />
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" name="accept" className="mt-1 size-5 accent-carmin" />
        <span>
          J'ai lu la <Link href="/confidentialite">politique de confidentialité</Link> et les{" "}
          <Link href="/mentions-legales">mentions légales</Link>.
        </span>
      </label>
      <StatusAlert status={status} />
      <Button type="submit" disabled={pending}>
        Créer mon compte
      </Button>
      <p className="text-sm text-muted">
        Déjà inscrit ? <Link href="/connexion">Se connecter</Link>
      </p>
    </SecureForm>
  );
}
