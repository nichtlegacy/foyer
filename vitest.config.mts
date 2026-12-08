import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `server-only` wirft außerhalb von Next absichtlich; für Tests ein leeres Modul
      "server-only": fileURLToPath(new URL("./src/server/test-leer.ts", import.meta.url)),
    },
  },
  // Keine foyer.yaml und keine Datenbank aus dem Arbeitsverzeichnis: Tests erwarten die Standards und legen ihre eigene Datei an
  test: { env: { FOYER_CONFIG: "/nonexistent/foyer.yaml", FOYER_DB_PATH: "/nonexistent/foyer-test.db" }, include: ["src/**/*.test.ts"], exclude: ["src/**/*.leak.test.ts", "node_modules/**"] },
});
