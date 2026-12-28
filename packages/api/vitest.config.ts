import { defineConfig } from "vitest/config";

export default defineConfig({
  // Hook tests opt in to jsdom with a `// @vitest-environment jsdom` pragma.
  test: { include: ["src/**/*.test.{ts,tsx}"] },
});
