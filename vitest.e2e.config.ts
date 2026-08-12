import { defineConfig } from "vitest/config";

// End-to-end tests: hit live RDAP servers over the network. Slower and dependent
// on registry availability, so they live apart from the unit suite.
export default defineConfig({
  test: {
    include: ["test/**/*.e2e.test.ts"],
    environment: "node",
    testTimeout: 20_000,
    hookTimeout: 20_000,
    retry: 1,
  },
});
