import path from "node:path";
import { defineConfig } from "vitest/config";

const root = import.meta.dirname;

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    setupFiles: ["./src/test/setup.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    pool: "forks",
  },
  resolve: {
    alias: {
      "@": path.resolve(root, "src"),
      // "server-only" lanza fuera de Next; en tests se sustituye por un módulo vacío.
      "server-only": path.resolve(root, "src/test/server-only-stub.ts"),
    },
  },
});
