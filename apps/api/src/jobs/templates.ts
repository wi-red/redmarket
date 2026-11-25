import type { EmailJob } from "@redmarket/queue";
import { safeText } from "@redmarket/shared";

const subjectSchema = safeText({ max: 120 });

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

type Content = { subject: string; intro: string; action?: string; outro?: string };

function contentOf(job: EmailJob): Content {
  switch (job.template) {
    case "verify_email":
      return {
        subject: "Confirmez votre adresse email",
        intro: "Pour activer votre compte RedMarket, confirmez votre adresse email.",
        action: "Confirmer mon adresse",
        outro:
          "Ce lien est valable une heure. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.",
      };
    case "reset_password":
      return {
        subject: "Réinitialisation de votre mot de passe",
        intro: "Une réinitialisation du mot de passe de votre compte RedMarket a été demandée.",
        action: "Choisir un nouveau mot de passe",
        outro:
          "Ce lien est valable 30 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.",
      };
    case "change_email_approve":
      return {
        subject: "Approuvez le changement d'adresse email",
        intro: "Un changement de l'adresse email de votre compte RedMarket a été demandé.",
        action: "Approuver le changement",
        outro:
          "Si vous n'êtes pas à l'origine de cette demande, ignorez cet email et changez votre mot de passe.",
      };
    case "change_email_confirm":
      return {
        subject: "Confirmez votre nouvelle adresse email",
        intro: "Confirmez que cette adresse sera désormais celle de votre compte RedMarket.",
        action: "Confirmer cette adresse",
        outro: "Ce lien est valable une heure.",
      };
    case "delete_account":
      return {
        subject: "Confirmez la suppression de votre compte",
        intro: "La suppression de votre compte RedMarket et de toutes vos données a été demandée.",
        action: "Supprimer mon compte",
        outro:
          "Cette action est définitive. Ce lien est valable une heure. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email et changez votre mot de passe.",
      };
    case "signup_attempt":
      return {
        subject: "Tentative d'inscription avec votre adresse",
        intro:
          "Quelqu'un a tenté de créer un compte RedMarket avec votre adresse email, qui possède déjà un compte.",
        action: "Réinitialiser mon mot de passe",
        outro:
          "Si c'était vous, connectez-vous ou réinitialisez votre mot de passe. Sinon, ignorez cet email.",
      };
    case "email_taken":
      return {
        subject: "Tentative de changement d'adresse email",
        intro:
          "Quelqu'un a tenté d'utiliser votre adresse email pour un autre compte RedMarket. Aucune action n'est nécessaire.",
      };
  }
}

export function renderEmail(job: EmailJob): { subject: string; text: string; html: string } {
  const content = contentOf(job);
  const subject = subjectSchema.parse(content.subject);
  const url = "url" in job ? job.url : undefined;
  const textParts = [content.intro];
  if (url && content.action) {
    textParts.push(`${content.action} : ${url}`);
  }
  if (content.outro) {
    textParts.push(content.outro);
  }
  const htmlParts = [`<p>${escapeHtml(content.intro)}</p>`];
  if (url && content.action) {
    htmlParts.push(`<p><a href="${escapeHtml(url)}">${escapeHtml(content.action)}</a></p>`);
  }
  if (content.outro) {
    htmlParts.push(`<p>${escapeHtml(content.outro)}</p>`);
  }
  return {
    subject,
    text: textParts.join("\n\n"),
    html: `<!doctype html><html lang="fr"><body>${htmlParts.join("")}</body></html>`,
  };
}
