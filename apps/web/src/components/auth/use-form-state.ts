"use client";

import { useState } from "react";

export type FormStatus = { kind: "idle" } | { kind: "error" | "success"; message: string };

export function useFormState() {
  const [status, setStatus] = useState<FormStatus>({ kind: "idle" });
  const [pending, setPending] = useState(false);
  return { status, setStatus, pending, setPending };
}
