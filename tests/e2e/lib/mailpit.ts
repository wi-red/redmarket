const BASE = "http://mailpit:8025";

const authHeader = (): Record<string, string> => {
  const credentials = process.env.MP_UI_AUTH;
  if (!credentials) throw new Error("MP_UI_AUTH absent de l'environnement du client");
  return { authorization: `Basic ${Buffer.from(credentials).toString("base64")}` };
};

const getJson = async <T>(path: string): Promise<T> => {
  const response = await fetch(`${BASE}${path}`, { headers: authHeader() });
  if (!response.ok) throw new Error(`mailpit ${path} : ${response.status}`);
  return (await response.json()) as T;
};

export const messageTextTo = async (
  recipient: string,
  timeoutMs = 30_000,
): Promise<{ subject: string; text: string }> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = await getJson<{ messages?: { ID: string }[] }>(
      `/api/v1/search?query=${encodeURIComponent(`to:"${recipient}"`)}&limit=1`,
    );
    const id = found.messages?.[0]?.ID;
    if (id) {
      const message = await getJson<{ Subject: string; Text: string }>(
        `/api/v1/message/${encodeURIComponent(id)}`,
      );
      return { subject: message.Subject, text: message.Text };
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("aucun email reçu dans Mailpit");
};
