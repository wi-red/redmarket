"use client";

import { useUrlToken } from "@/lib/use-url-token";
import { EmailTokenConfirm } from "./email-token-confirm";

export function ConfirmEmailChange() {
  const token = useUrlToken();
  if (token === undefined) return null;
  return <EmailTokenConfirm action="Confirmer le changement d'email" token={token} />;
}
