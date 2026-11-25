import { type EmailJob, emailTemplates } from "@redmarket/queue";
import { describe, expect, it } from "vitest";
import { createEmailConsumer } from "../src/jobs/email-consumer.ts";
import { escapeHtml, renderEmail } from "../src/jobs/templates.ts";

function job(template: (typeof emailTemplates)[number]): EmailJob {
  return template === "email_taken"
    ? { template, to: "a@example.test" }
    : ({
        template,
        to: "a@example.test",
        url: "https://redmarket.test:8443/x?token=a&b=<c>",
      } as EmailJob);
}

describe("renderEmail", () => {
  it.each(emailTemplates)(
    "rend %s sans CR/LF dans le sujet et avec un lien échappé",
    (template) => {
      const message = renderEmail(job(template));
      expect(message.subject).not.toMatch(/[\r\n]/);
      expect(message.subject.length).toBeGreaterThan(5);
      expect(message.html).not.toContain("<c>");
      if (template !== "email_taken") {
        expect(message.html).toContain("b=&lt;c&gt;");
        expect(message.text).toContain("https://redmarket.test:8443/x");
      }
    },
  );

  it("n'inclut jamais de donnée saisie par un utilisateur (aucun nom)", () => {
    const message = renderEmail({
      template: "verify_email",
      to: "a@example.test",
      url: "https://redmarket.test:8443/v?token=t",
    });
    expect(message.text).not.toMatch(/Bonjour [A-Z]/);
  });

  it("échappe & une seule fois et ré-échappe un contenu déjà échappé", () => {
    expect(escapeHtml("a&b")).toBe("a&amp;b");
    expect(escapeHtml("&amp;")).toBe("&amp;amp;");
    expect(escapeHtml("&lt;script&gt;")).toBe("&amp;lt;script&amp;gt;");
    expect(escapeHtml("sans caractère spécial")).toBe("sans caractère spécial");
  });

  it("échappe le HTML", () => {
    expect(escapeHtml(`<a href="x">'&</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&lt;/a&gt;",
    );
  });
});

describe("consommateur notify.email", () => {
  function setup(reserveResults: boolean[]) {
    const sent: unknown[] = [];
    const released: string[] = [];
    let call = 0;
    const consumer = createEmailConsumer({
      limiter: {
        hashOf: (email) => `h-${email}`,
        reserve: async () => reserveResults[call++] ?? false,
        release: async (email) => {
          released.push(email);
        },
      },
      transport: { sendMail: async (message) => void sent.push(message) },
      from: "noreply@redmarket.test",
      log: { info: () => undefined, error: () => undefined },
    });
    return { consumer, sent, released };
  }

  it("envoie quand la limite le permet", async () => {
    const { consumer, sent } = setup([true]);
    expect(await consumer(job("verify_email"))).toBe("sent");
    expect(sent).toHaveLength(1);
  });

  it("n'envoie pas au-delà de la limite", async () => {
    const { consumer, sent } = setup([true, false]);
    expect(await consumer(job("verify_email"))).toBe("sent");
    expect(await consumer(job("verify_email"))).toBe("limited");
    expect(sent).toHaveLength(1);
  });

  it("libère le quota quand l'envoi échoue", async () => {
    const released: string[] = [];
    const consumer = createEmailConsumer({
      limiter: {
        hashOf: (e) => e,
        reserve: async () => true,
        release: async (e) => void released.push(e),
      },
      transport: { sendMail: async () => Promise.reject(new Error("smtp down")) },
      from: "noreply@redmarket.test",
      log: { info: () => undefined, error: () => undefined },
    });
    await expect(consumer(job("verify_email"))).rejects.toThrow("smtp down");
    expect(released).toEqual(["a@example.test"]);
  });
});
