import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="mx-auto flex w-full max-w-md flex-col gap-4 p-6">
      <h1 className="font-display text-2xl font-extrabold tracking-tight">{title}</h1>
      {children}
    </Card>
  );
}
