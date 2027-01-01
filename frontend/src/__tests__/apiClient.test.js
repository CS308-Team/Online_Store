import { describe, it, expect, vi, afterEach } from "vitest";
import { apiRequest } from "../api/client";

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("apiRequest timeout (SHOP-358)", () => {
  it("cancels the request and fails with status 0 after the timeout", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    const request = apiRequest("/slow", { timeout: 1000 });
    const check = expect(request).rejects.toMatchObject({ status: 0, message: "The server took too long to answer. Please try again." });
    await vi.advanceTimersByTimeAsync(1000);
    await check;
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  });
  it("returns the answer when it comes in time", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => ({ hello: "there" }) });
    expect(await apiRequest("/fast", { timeout: 1000 })).toEqual({ hello: "there" });
  });
  it("sends no abort signal when no timeout is given", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => [] });
    await apiRequest("/plain");
    expect(fetchMock.mock.calls[0][1].signal).toBeUndefined();
  });
});
