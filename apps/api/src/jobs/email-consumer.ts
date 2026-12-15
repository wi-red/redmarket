import type { EmailJob } from "@redmarket/queue";
import type { MailLimiter } from "./mail-limits.ts";
import { renderEmail } from "./templates.ts";

export type MailTransport = {
  sendMail: (message: {
    from: string;
    to: string;
    subject: string;
    text: string;
    html: string;
  }) => Promise<unknown>;
};

export type EmailConsumerDeps = {
  limiter: MailLimiter;
  transport: MailTransport;
  from: string;
  log: {
    info: (data: object, message: string) => void;
    error: (data: object, message: string) => void;
  };
};

export function createEmailConsumer(deps: EmailConsumerDeps) {
  return async function consume(job: EmailJob): Promise<"sent" | "limited"> {
    const recipient = deps.limiter.hashOf(job.to).slice(0, 12);
    if (!(await deps.limiter.reserve(job.to))) {
      deps.log.info(
        { recipient, template: job.template },
        "email non envoyé : limite par destinataire",
      );
      return "limited";
    }
    const message = renderEmail(job);
    try {
      await deps.transport.sendMail({ from: deps.from, to: job.to, ...message });
    } catch (error) {
      await deps.limiter.release(job.to);
      deps.log.error(
        { recipient, template: job.template, err: { name: (error as Error).name } },
        "envoi SMTP échoué",
      );
      throw error;
    }
    deps.log.info({ recipient, template: job.template }, "email envoyé");
    return "sent";
  };
}
