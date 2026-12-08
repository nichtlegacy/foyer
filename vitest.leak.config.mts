import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Leck-Test gegen den fertigen Build: `npm run build:leak && npm run test:leak` (siehe package.json, check) */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./src/server/test-leer.ts", import.meta.url)),
    },
  },
  test: { include: ["src/**/*.leak.test.ts"], testTimeout: 120_000, hookTimeout: 120_000 },
});
