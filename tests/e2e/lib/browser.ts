import type { Page } from "@playwright/test";

export const watchPage = (page: Page) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      problems.push(`console ${message.type()} : ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => problems.push(`pageerror : ${error.message}`));
  page.on("dialog", (dialog) => {
    problems.push(`dialog : ${dialog.message()}`);
    void dialog.dismiss();
  });
  page.on("requestfailed", (request) => {
    if (request.failure()?.errorText === "net::ERR_ABORTED") return;
    problems.push(`requête échouée : ${request.url()}`);
  });
  return problems;
};

export const trackCspViolations = (page: Page) =>
  page.addInitScript(() => {
    const store: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = store;
    document.addEventListener("securitypolicyviolation", (event) => {
      store.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });

export const cspViolations = (page: Page) =>
  page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
