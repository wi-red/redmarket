import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { DeleteConfirm } from "@/components/auth/delete-confirm";

export const metadata: Metadata = { title: "Confirmation de suppression" };

export default function Page() {
  return (
    <AuthShell title="Suppression du compte">
      <DeleteConfirm />
    </AuthShell>
  );
}
