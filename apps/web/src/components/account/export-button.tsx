"use client";

import { Download } from "lucide-react";
import { StatusAlert } from "@/components/auth/status-alert";
import { useFormState } from "@/components/auth/use-form-state";
import { Button } from "@/components/ui/button";
import { API_PATHS } from "@/lib/api";
import { MESSAGES, messageForStatus } from "@/lib/messages";

export function ExportButton() {
  const { status, setStatus, pending, setPending } = useFormState();

  async function download() {
    setPending(true);
    const response = await fetch(API_PATHS.exportData, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    setPending(false);
    if (!response.ok) {
      return setStatus({
        kind: "error",
        message: messageForStatus(response.status, MESSAGES.generic),
      });
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = "redmarket-export.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus({ kind: "success", message: "Export téléchargé." });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-zinc-400">
        Téléchargez toutes les données de votre compte au format JSON.
      </p>
      <StatusAlert status={status} />
      <Button variant="secondary" onClick={download} disabled={pending}>
        <Download className="mr-2 size-4" aria-hidden="true" />
        Exporter mes données
      </Button>
    </div>
  );
}
