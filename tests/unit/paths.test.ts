import { expect, it } from "vitest";
import { internalPath, isPublicPath } from "@/lib/paths";

it("only ever returns to a page on this site", () => {
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/\n/evil.example", "", null, "evil"]) expect(internalPath(bad)).toBe("/dashboard");
  expect(internalPath("/jobs?q=a#x")).toBe("/jobs?q=a#x");
});
it("keeps everything private unless it is listed", () => {
  for (const p of ["/", "/sign-in", "/p/asha", "/u/abc", "/api/rpc/x", "/auth/confirm"]) expect(isPublicPath(p)).toBe(true);
  for (const p of ["/dashboard", "/admin", "/privacy-settings", "/pages", "/users", "/reset-password", "/sign-in/x"]) expect(isPublicPath(p)).toBe(false);
});
