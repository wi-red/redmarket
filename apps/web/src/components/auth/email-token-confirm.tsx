"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ApiError, apiPost } from "@/lib/api";
import { MESSAGES, messageForStatus } from "@/lib/messages";
import { StatusAlert } from "./status-alert";
import { useFormState } from "./use-form-state";

const DONE: Record<string, string> = {
  verify_email: "Adresse email vérifiée. Vous pouvez vous connecter.",
  change_email_approve:
    "Changement approuvé. Confirmez-le maintenant depuis le lien envoyé à la nouvelle adresse.",
  change_email_confirm: "Adresse email modifiée.",
};

export function EmailTokenConfirm({ action, token }: { action: string; token: string | null }) {
  const [done, setDone] = useState(false);
  const { status, setStatus, pending, setPending } = useFormState();

  if (!token && !done) return <Alert kind="error">{MESSAGES.invalidToken}</Alert>;

  async function confirm() {
    setPending(true);
    try {
      const result = await apiPost<{ purpose?: string }>("/api/email/verify", { token });
      setDone(true);
      setStatus({
        kind: "success",
        message: DONE[result.purpose ?? ""] ?? "Opération effectuée.",
      });
    } catch (error) {
      const code = error instanceof ApiError ? error.status : undefined;
      setStatus({
        kind: "error",
        message: messageForStatus(code, MESSAGES.invalidToken),
      });
    }
    setPending(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <StatusAlert status={status} />
      {done ? (
        <Link href="/connexion">Se connecter</Link>
      ) : (
        <Button onClick={confirm} disabled={pending}>
          {action}
        </Button>
      )}
    </div>
  );
}
