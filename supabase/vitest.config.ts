import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // PGlite boots a WASM Postgres per database; give startup room instead of flaking.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Each worker holds a whole Postgres in memory.
    maxWorkers: 2,
  },
});
