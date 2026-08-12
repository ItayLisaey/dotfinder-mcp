import { defineConfig } from "vitest/config";

// Unit tests: fast, deterministic, no network (fetch is mocked).
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
