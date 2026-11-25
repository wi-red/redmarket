import type { InputHTMLAttributes } from "react";
import { Input } from "./input";

type Props = InputHTMLAttributes<HTMLInputElement> & { id: string; label: string };

export function Field({ id, label, ...props }: Props) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-zinc-200">
        {label}
      </label>
      <Input id={id} name={id} {...props} />
    </div>
  );
}
