import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export function SearchForm({
  size = "compact",
  defaultValue = "",
}: {
  size?: "compact" | "large";
  defaultValue?: string;
}) {
  const large = size === "large";
  return (
    <search className="flex w-full">
      <form action="/recherche" method="get" className="flex w-full gap-2">
        <input
          type="search"
          name="q"
          aria-label="Rechercher un composant"
          placeholder={large ? "Rechercher un composant, ex. RTX 5070" : "Rechercher"}
          defaultValue={defaultValue}
          maxLength={100}
          autoComplete="off"
          className={cn(
            "w-full min-w-0 rounded-xs border border-line-strong bg-paper px-3 text-ink placeholder:text-muted",
            large ? "h-14 text-lg" : "h-10 text-sm",
          )}
        />
        <Button type="submit" className={large ? "h-14 px-6 text-base sm:h-14" : "px-3"}>
          <Search className="size-4" aria-hidden="true" />
          <span className={large ? "" : "sr-only"}>Rechercher</span>
        </Button>
      </form>
    </search>
  );
}
