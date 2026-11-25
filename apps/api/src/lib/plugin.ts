import type { FastifyInstance } from "fastify";

export function plugin<Options extends object = Record<never, never>>(
  register: (app: FastifyInstance, options: Options) => Promise<void>,
) {
  const marked = register as typeof register & { [key: symbol]: boolean };
  marked[Symbol.for("skip-override")] = true;
  return marked;
}
