import { describe, expect, it } from "vitest";
import config from "../vitest.order.config";

describe("order proof config", () => {
  it("shuffles and prints one JSON report on stdout", () => {
    expect(config.test?.sequence?.shuffle).toBe(true);
    expect(config.test?.reporters).toEqual([["json", { stdout: true }]]);
    expect(config.test?.include).toEqual(["test/**/*.test.ts"]);
  });
});
