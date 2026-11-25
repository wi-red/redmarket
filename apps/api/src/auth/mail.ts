import { type EmailJob, emailJobSchema } from "@redmarket/queue";

export type MailQueue = { add: (name: string, data: EmailJob) => Promise<unknown> };

export function createSendMail(queue: MailQueue) {
  return async function sendMail(job: EmailJob): Promise<void> {
    const payload = emailJobSchema.parse(job);
    await queue.add(payload.template, payload);
  };
}

export type SendMail = ReturnType<typeof createSendMail>;
