import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata: Metadata = { title: "Inscription" };

export default function Page() {
  return (
    <AuthShell title="Inscription">
      <SignUpForm />
    </AuthShell>
  );
}
