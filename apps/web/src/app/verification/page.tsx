import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { VerificationPanel } from "@/components/auth/verification-panel";

export const metadata: Metadata = { title: "Vérification de l'email" };

export default function Page() {
  return (
    <AuthShell title="Vérification de l'email">
      <Suspense>
        <VerificationPanel />
      </Suspense>
    </AuthShell>
  );
}
