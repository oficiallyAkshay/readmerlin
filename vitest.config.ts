import { defineConfig } from "vitest/config";
import { readFileSync } from "node:fs";

export default defineConfig({
  define: {
    __VERSION__: JSON.stringify("test"),
    __RULES_MD__: JSON.stringify(readFileSync("src/rules/RULES.md", "utf8")),
    __WORKFLOW_YML__: JSON.stringify(readFileSync("templates/readme-check.yml", "utf8")),
    __CLONES_YML__: JSON.stringify(readFileSync("templates/clonometer.yml", "utf8")),
  },
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/cache-env.ts"],
    // Many tests start node processes; beside 20 busy processes a dozen of them outlast the 5000 ms
    // default. 60000 ms holds under that load and still stops a real hang.
    testTimeout: 60000,
    coverage: {
      provider: "v8",
      // Every source file counts toward the bar, including one no test imports.
      include: ["src/**/*.ts"],
      reporter: ["text", "lcov"],
      thresholds: {
        statements: 100,
        branches: 100,
        functions: 100,
        lines: 100,
      },
    },
  },
});
