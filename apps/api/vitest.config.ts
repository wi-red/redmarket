import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

try {
  process.loadEnvFile(new URL("../../.env", import.meta.url));
} catch {}

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@redmarket/shared": source("../../packages/shared/src/index.ts"),
      "@redmarket/queue": source("../../packages/queue/src/index.ts"),
      "@redmarket/db/migrate": source("../../packages/db/src/migrate.ts"),
      "@redmarket/db": source("../../packages/db/src/index.ts"),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: ["./test/setup/no-external-network.ts"],
    globalSetup: ["./test/integration/setup.ts"],
    testTimeout: 20_000,
    fileParallelism: false,
  },
});
