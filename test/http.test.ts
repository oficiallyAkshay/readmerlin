import { describe, expect, it } from "vitest";
import { DEFAULT_TIMEOUT_MS, USER_AGENT, request } from "../src/http.js";

describe("request", () => {
  it("sends one user-agent and a time limit on every call", async () => {
    let seen: RequestInit | undefined;
    const fake = (async (_url: string, init?: RequestInit) => ((seen = init), new Response("ok"))) as unknown as typeof fetch;
    await request(fake, "https://example.test/a", { accept: "text/plain" });
    expect((seen?.headers as Record<string, string>)["user-agent"]).toBe(USER_AGENT);
    expect((seen?.headers as Record<string, string>).accept).toBe("text/plain");
    expect(seen?.signal).toBeInstanceOf(AbortSignal);
    expect(DEFAULT_TIMEOUT_MS).toBe(8000);
  });
});
