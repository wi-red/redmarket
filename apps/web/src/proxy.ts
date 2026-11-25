import { type NextRequest, NextResponse } from "next/server";
import { buildCsp, generateNonce, referrerPolicyFor, STATIC_SECURITY_HEADERS } from "@/lib/csp";
import { loadEnv } from "@/lib/env";

const env = loadEnv();
const dev = env.NODE_ENV !== "production";
const devHost = dev ? new URL(env.APP_URL).host : null;

export function proxy(request: NextRequest) {
  if (dev && devHost && request.headers.get("host") !== devHost) {
    return new NextResponse("Hôte non autorisé", { status: 421 });
  }

  const { pathname } = request.nextUrl;

  const nonce = generateNonce();
  const csp = buildCsp({ nonce, dev, upgradeInsecure: !dev });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Referrer-Policy", referrerPolicyFor(pathname));
  for (const [name, value] of Object.entries(STATIC_SECURITY_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
}

export const config = {
  matcher: [{ source: "/((?!api/|healthz$|_next/static|_next/image|favicon.ico).*)" }],
};
