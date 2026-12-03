import { afterEach, describe, expect, it, vi } from "vitest";
import { checkForUpdates } from "@main/lib/check-for-updates";
import { UPDATE_ERRORS } from "@shared/messages";

const LATEST_URL = "https://api.github.com/repos/rabira-hierpa/Nota/releases/latest";

afterEach(() => {
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("checkForUpdates", () => {
  it("reports an available newer release, stripping a leading v", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ tag_name: "v1.2.0" }));
    await expect(checkForUpdates("1.1.0", fetchImpl)).resolves.toEqual({
      success: true,
      data: { kind: "available", version: "1.2.0" },
    });
  });

  it("reports latest when the release is the same or older", async () => {
    const same = vi.fn(async () => jsonResponse({ tag_name: "v1.1.0" }));
    await expect(checkForUpdates("1.1.0", same)).resolves.toEqual({
      success: true,
      data: { kind: "latest" },
    });
    const older = vi.fn(async () => jsonResponse({ tag_name: "1.0.0" }));
    await expect(checkForUpdates("1.1.0", older)).resolves.toEqual({
      success: true,
      data: { kind: "latest" },
    });
  });

  it("asks GitHub with the exact URL, headers and a 10s abort signal", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    const fetchImpl = vi.fn(async () => jsonResponse({ tag_name: "v1.2.0" }));
    await checkForUpdates("1.0.0", fetchImpl);
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(fetchImpl).toHaveBeenCalledWith(LATEST_URL, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Nota" },
      signal: expect.any(AbortSignal),
    });
  });

  it("returns UPDATE_ERRORS.failed for offline, timeout, HTTP and parse failures", async () => {
    const cases: Array<() => Promise<Response>> = [
      async () => {
        throw new TypeError("fetch failed");
      },
      async () => {
        const error = new Error("The operation was aborted due to timeout");
        error.name = "TimeoutError";
        throw error;
      },
      async () => new Response("nope", { status: 403 }),
      async () => new Response("missing", { status: 404 }),
      async () => new Response("not-json", { status: 200, headers: { "Content-Type": "application/json" } }),
      async () => jsonResponse({ name: "Release" }),
      async () => jsonResponse({ tag_name: "not-a-version" }),
    ];

    for (const fetchImpl of cases) {
      await expect(checkForUpdates("1.0.0", fetchImpl)).resolves.toEqual({
        success: false,
        error: UPDATE_ERRORS.failed,
      });
    }
  });
});
