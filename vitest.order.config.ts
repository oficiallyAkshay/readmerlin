import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";

// The order proof: run the whole suite in a shuffled order and print one JSON report on stdout.
// Vitest 5 writes `--reporter=json` to .vitest/json/output.json and prints a "JSON report written
// to" line, so a reader that parses stdout fails on that line. The `stdout` option keeps stdout pure.
export default mergeConfig(
  base,
  defineConfig({
    test: {
      reporters: [["json", { stdout: true }]],
      sequence: { shuffle: true },
    },
  }),
);
