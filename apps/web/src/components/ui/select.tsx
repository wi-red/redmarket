import type { SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-11 w-full rounded-xs border border-line-strong bg-paper px-3 text-ink sm:h-10",
        className,
      )}
      {...props}
    />
  );
}
