import type { ReactNode } from "react";
import { Card, CardTitle } from "@/components/ui/card";

export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="mx-auto flex w-full max-w-md flex-col gap-4">
      <CardTitle>{title}</CardTitle>
      {children}
    </Card>
  );
}
