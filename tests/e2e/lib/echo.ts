export type Echo = {
  ip: string;
  clientIp: string;
  xForwardedFor: string | null;
  xRmClientIp: string | null;
  origin: string | null;
  secFetchSite: string | null;
  trustProxy: string[];
};

export const parseEcho = (text: string): Echo => {
  const data = JSON.parse(text) as Record<string, unknown>;
  const asString = (value: unknown) => (typeof value === "string" ? value : null);
  return {
    ip: String(data.ip),
    clientIp: String(data.clientIp),
    xForwardedFor: asString(data.xForwardedFor),
    xRmClientIp: asString(data.xRmClientIp),
    origin: asString(data.origin),
    secFetchSite: asString(data.secFetchSite),
    trustProxy: Array.isArray(data.trustProxy) ? data.trustProxy.map(String) : [],
  };
};

export const ECHO_PATH = "/api/_e2e/echo";
