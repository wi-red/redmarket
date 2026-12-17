export type NetErrorCode =
  | "bad_url"
  | "blocked_host"
  | "blocked_ip"
  | "too_many_redirects"
  | "bad_redirect"
  | "too_large"
  | "timeout"
  | "network";

export class NetError extends Error {
  readonly code: NetErrorCode;

  constructor(code: NetErrorCode, message: string) {
    super(message);
    this.name = "NetError";
    this.code = code;
  }
}
