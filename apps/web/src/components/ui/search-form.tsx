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
          placeholder="Rechercher un composant (ex. RTX 5070)"
          defaultValue={defaultValue}
          maxLength={100}
          autoComplete="off"
          className={cn(
            "w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 text-zinc-100 placeholder:text-zinc-500 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-red-500",
            large ? "h-14 text-base" : "h-9 text-sm",
          )}
        />
        <Button type="submit" className={large ? "h-14 px-6" : "h-9 px-3"}>
          <Search className="size-4" aria-hidden="true" />
          <span className={large ? "ml-2" : "sr-only"}>Rechercher</span>
        </Button>
      </form>
    </search>
  );
}
