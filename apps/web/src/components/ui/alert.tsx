import { AlertCircle, CheckCircle2 } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Alert({ kind, children }: { kind: "error" | "success"; children: ReactNode }) {
  const Icon = kind === "error" ? AlertCircle : CheckCircle2;
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-xs border px-3 py-2 text-sm text-ink",
        kind === "error" ? "border-carmin bg-paper" : "border-good bg-good-bg",
      )}
    >
      <Icon
        className={cn(
          "mt-0.5 size-4 shrink-0",
          kind === "error" ? "text-carmin-text" : "text-good",
        )}
        aria-hidden="true"
      />
      <div>{children}</div>
    </div>
  );
}
