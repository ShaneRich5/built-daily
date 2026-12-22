import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS } from "@/lib/security-headers";
import nextConfig from "@/next.config";

function headerMap() {
  return new Map(SECURITY_HEADERS.map((h) => [h.key.toLowerCase(), h.value]));
}

describe("SECURITY_HEADERS", () => {
  it("blocks framing, sniffing and full-URL referrers", () => {
    const headers = headerMap();
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'",
    );
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(headers.get("strict-transport-security")).toMatch(/max-age=\d+/);
  });

  it("has no duplicate header names", () => {
    expect(headerMap().size).toBe(SECURITY_HEADERS.length);
  });

  it("is applied to every route by next.config", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const all = rules.find((r) => r.source === "/:path*");
    expect(all?.headers).toEqual(SECURITY_HEADERS);
  });
});
