import type { ReactNode } from "react";

export function Prose({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-4 leading-7 text-ink [&_h2]:mt-6 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-bold [&_li]:max-w-[68ch] [&_p]:max-w-[68ch] [&_ul]:list-disc [&_ul]:pl-5">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">{title}</h1>
      {children}
    </article>
  );
}
