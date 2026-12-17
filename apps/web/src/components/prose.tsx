import type { ReactNode } from "react";

export function Prose({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-4 text-sm leading-6 text-zinc-300 [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-zinc-50 [&_ul]:list-disc [&_ul]:pl-5">
      <h1 className="text-2xl font-bold text-zinc-50">{title}</h1>
      {children}
    </article>
  );
}
