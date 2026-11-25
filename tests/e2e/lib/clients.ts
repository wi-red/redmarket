export const ORIGIN = "https://redmarket.test:8444";

export type Source = {
  name: string;
  ipv4: string;
  ipv6: string;
  family: 4 | 6;
};

export const SOURCES = {
  playwright: {
    name: "playwright",
    ipv4: "172.29.11.20",
    ipv6: "fd7a:3c1e:5b9d:11::20",
    family: 4,
  },
  a: { name: "client-a", ipv4: "172.29.11.21", ipv6: "fd7a:3c1e:5b9d:11::21", family: 4 },
  b: { name: "client-b", ipv4: "172.29.11.22", ipv6: "fd7a:3c1e:5b9d:11::22", family: 4 },
  c: { name: "client-c", ipv4: "172.29.11.23", ipv6: "fd7a:3c1e:5b9d:11::23", family: 6 },
  d: { name: "client-d", ipv4: "172.29.11.24", ipv6: "fd7a:3c1e:5b9d:11::24", family: 6 },
} as const satisfies Record<string, Source>;

export const expectedIp = (source: Source): string =>
  source.family === 6 ? source.ipv6 : source.ipv4;

export type AgentRequest = {
  method?: string;
  path: string;
  headers?: Record<string, string>;
  body?: unknown;
};

export type AgentResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

const agentCall = async (source: Source, payload: unknown): Promise<unknown> => {
  const response = await fetch(`http://${source.name}:9000/request`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`agent ${source.name} : ${response.status}`);
  }
  return response.json();
};

export const viaClient = async (source: Source, request: AgentRequest): Promise<AgentResponse> =>
  (await agentCall(source, request)) as AgentResponse;

export const burstFromClient = async (
  source: Source,
  request: AgentRequest,
  count: number,
): Promise<Record<string, number>> => {
  const result = (await agentCall(source, { ...request, repeat: count })) as {
    statuses: Record<string, number>;
  };
  return result.statuses;
};

export const sameOriginHeaders = (extra: Record<string, string> = {}): Record<string, string> => ({
  origin: ORIGIN,
  ...extra,
});
