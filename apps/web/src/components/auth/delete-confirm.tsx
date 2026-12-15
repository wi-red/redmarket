"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SecureForm } from "@/components/ui/secure-form";
import { API_PATHS, ApiError, apiGet, apiPost } from "@/lib/api";
import { MESSAGES, messageForStatus } from "@/lib/messages";
import { useUrlToken } from "@/lib/use-url-token";
import { StatusAlert } from "./status-alert";
import { useFormState } from "./use-form-state";

type Me = { hasPassword: boolean };

export function DeleteConfirm() {
  const router = useRouter();
  const token = useUrlToken();
  const [tokenUsed, setTokenUsed] = useState(false);
  const { status, setStatus, pending, setPending } = useFormState();
  const me = useQuery({ queryKey: ["me"], queryFn: () => apiGet<Me>(API_PATHS.me) });

  if (token === undefined) return null;
  if (!token || tokenUsed) return <Alert kind="error">{MESSAGES.invalidToken}</Alert>;
  if (me.isPending) return <p className="text-sm text-zinc-400">Chargement…</p>;

  const askPassword = me.isError || me.data.hasPassword;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    setPending(true);
    try {
      await apiPost("/api/auth/delete-user", { token, ...(password ? { password } : {}) });
      setTokenUsed(true);
      router.replace("/compte-supprime");
    } catch (error) {
      const code = error instanceof ApiError ? error.status : undefined;
      setStatus({ kind: "error", message: messageForStatus(code, MESSAGES.invalidToken) });
      setPending(false);
    }
  }

  return (
    <SecureForm onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-zinc-300">
        Cette action supprime définitivement votre compte et toutes vos données.
      </p>
      {askPassword ? (
        <Field
          id="password"
          label="Mot de passe"
          type="password"
          autoComplete="current-password"
          maxLength={128}
        />
      ) : null}
      <StatusAlert status={status} />
      <Button type="submit" variant="danger" disabled={pending}>
        Confirmer la suppression
      </Button>
      <Link href="/compte" className="text-sm">
        Annuler
      </Link>
    </SecureForm>
  );
}
