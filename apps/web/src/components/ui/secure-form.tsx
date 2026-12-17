import type { FormHTMLAttributes } from "react";

export function SecureForm({ children, ...props }: FormHTMLAttributes<HTMLFormElement>) {
  return (
    <form {...props} method="post" noValidate>
      {children}
      <noscript>
        <p role="alert" className="text-sm text-ink">
          JavaScript est nécessaire pour envoyer ce formulaire.
        </p>
      </noscript>
    </form>
  );
}
