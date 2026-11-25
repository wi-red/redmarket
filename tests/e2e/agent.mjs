import http from "node:http";

const TARGET = "https://redmarket.test:8444";
const PORT = 9000;
const MAX_BODY = 65_536;
const MAX_REPEAT = 2000;
const CONCURRENCY = 25;

const readJson = (request) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("corps trop grand"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });

const send = async (spec) => {
  if (typeof spec.path !== "string" || !spec.path.startsWith("/") || spec.path.startsWith("//")) {
    throw new Error("chemin invalide");
  }
  const response = await fetch(`${TARGET}${spec.path}`, {
    method: spec.method ?? "GET",
    headers: spec.headers ?? {},
    body: spec.body === undefined ? undefined : JSON.stringify(spec.body),
    redirect: "manual",
  });
  const text = (await response.text()).slice(0, MAX_BODY);
  return {
    status: response.status,
    headers: Object.fromEntries(response.headers),
    body: text,
  };
};

const burst = async (spec, count) => {
  const statuses = {};
  let next = 0;
  const worker = async () => {
    while (next < count) {
      next += 1;
      const result = await send(spec).catch(() => ({ status: 0 }));
      statuses[result.status] = (statuses[result.status] ?? 0) + 1;
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, count) }, worker));
  return { statuses };
};

http
  .createServer(async (request, response) => {
    const reply = (status, payload) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(payload));
    };
    try {
      if (request.method === "GET" && request.url === "/healthz") {
        return reply(200, { status: "ok" });
      }
      if (request.method !== "POST" || request.url !== "/request") {
        return reply(404, { error: "not found" });
      }
      const spec = await readJson(request);
      if (spec.repeat !== undefined) {
        const count = Number(spec.repeat);
        if (!Number.isInteger(count) || count < 1 || count > MAX_REPEAT) {
          return reply(400, { error: "repeat invalide" });
        }
        return reply(200, await burst(spec, count));
      }
      return reply(200, await send(spec));
    } catch (error) {
      return reply(400, { error: error instanceof Error ? error.message : "erreur" });
    }
  })
  .listen(PORT, "0.0.0.0");
