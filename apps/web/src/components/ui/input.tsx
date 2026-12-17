import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-11 w-full rounded-xs border border-line-strong bg-paper px-3 text-ink placeholder:text-muted disabled:opacity-50 sm:h-10",
        className,
      )}
      {...props}
    />
  );
}
