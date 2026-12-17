import { cn } from "@/lib/cn";

const TAG_SHAPE = "[clip-path:polygon(12px_0,100%_0,100%_100%,12px_100%,0_50%)]";

export function PriceTagMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path
        d="M8 3h13v18H8L2 12 8 3Zm2 7.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Z"
        fillRule="evenodd"
      />
    </svg>
  );
}

export function PriceTag({
  label,
  children,
  size = "md",
  swing = false,
  className,
}: {
  label: string;
  children: string;
  size?: "md" | "lg";
  swing?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative inline-flex origin-left items-center bg-carmin font-display font-extrabold leading-none text-on-carmin tnum font-stretch-semi-condensed",
        TAG_SHAPE,
        size === "lg" ? "py-3 pr-5 pl-9 text-4xl" : "py-1.5 pr-3 pl-6 text-lg",
        swing && "motion-safe:animate-tag-swing",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-1/2 -translate-y-1/2 rounded-full bg-paper",
          size === "lg" ? "left-4 size-2.5" : "left-2.5 size-1.5",
        )}
      />
      <span className="sr-only">{label} : </span>
      {children}
    </span>
  );
}
