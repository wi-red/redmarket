import { Alert } from "@/components/ui/alert";
import type { FormStatus } from "./use-form-state";

export function StatusAlert({ status }: { status: FormStatus }) {
  if (status.kind === "idle") return null;
  return <Alert kind={status.kind}>{status.message}</Alert>;
}
