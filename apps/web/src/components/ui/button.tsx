"use client";

import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { useHydrated } from "@/lib/use-hydrated";

const variants = {
  primary: "bg-carmin text-on-carmin hover:brightness-110",
  secondary: "border border-line-strong bg-paper text-ink hover:bg-ground",
  danger: "border border-carmin bg-paper text-carmin-text hover:bg-ground",
  ghost: "text-ink hover:bg-paper",
} as const;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants };

export function Button({
  variant = "primary",
  className,
  type = "button",
  disabled,
  ...props
}: Props) {
  const hydrated = useHydrated();
  return (
    <button
      type={type}
      disabled={disabled || (type === "submit" && !hydrated)}
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 rounded-xs px-4 text-sm font-semibold no-underline transition-colors hover:no-underline disabled:pointer-events-none disabled:opacity-50 sm:h-10",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
