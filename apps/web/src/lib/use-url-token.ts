"use client";

import { useEffect, useState } from "react";

export function useUrlToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token"));
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  return token;
}
