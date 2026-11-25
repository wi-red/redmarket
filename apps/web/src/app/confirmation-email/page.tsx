import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { ConfirmEmailChange } from "@/components/auth/confirm-email-change";

export const metadata: Metadata = { title: "Confirmation du changement d'email" };

export default function Page() {
  return (
    <AuthShell title="Changement d'email">
      <ConfirmEmailChange />
    </AuthShell>
  );
}
