export const MESSAGES = {
  signInFailed:
    "Connexion impossible. Vérifiez vos identifiants et que votre adresse email est vérifiée.",
  signUpDone:
    "Si l'adresse peut être utilisée, un email de confirmation vient d'être envoyé. Ouvrez le lien qu'il contient pour activer le compte.",
  resetRequested:
    "Si un compte correspond à cette adresse, un email de réinitialisation vient d'être envoyé.",
  resetFailed: "Ce lien est invalide ou expiré. Demandez-en un nouveau.",
  verificationSent:
    "Si un compte non vérifié correspond à cette adresse, un nouvel email vient d'être envoyé.",
  tooManyRequests: "Trop de tentatives. Réessayez dans quelques minutes.",
  unavailable: "Service momentanément indisponible. Réessayez plus tard.",
  invalidToken: "Ce lien est invalide, expiré ou déjà utilisé.",
  generic: "L'opération a échoué. Vérifiez les informations saisies et réessayez.",
} as const;

export function messageForStatus(status: number | undefined, fallback: string): string {
  if (status === 429) return MESSAGES.tooManyRequests;
  if (status === 503) return MESSAGES.unavailable;
  return fallback;
}
