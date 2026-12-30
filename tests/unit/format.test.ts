import { describe, expect, it } from "vitest";
import { counted, formatDate, salaryText } from "@/lib/format";
import { extraFilters, readFilters, writeFilters } from "@/lib/job-filters";
import { COUNTRIES, countryName } from "@/lib/places";

const pay = (min: number | null, max: number | null, currency: string | null, period: "year" | "hour" | "month" | null, est = false) => salaryText({ salary_min: min, salary_max: max, salary_currency: currency, salary_period: period, salary_estimated: est });
describe("pay in words", () => {
  it("keeps cents on hourly pay", () => expect(pay(62.98, 70, "USD", "hour")).toBe("$62.98 to $70 an hour"));
  it("uses lakh and crore for rupees", () => { expect(pay(1_200_000, 2_450_000, "INR", "year")).toBe("₹12 lakh to ₹25 lakh a year"); expect(pay(null, 12_500_000, "INR", "year")).toBe("Up to ₹1.3 crore a year"); });
  it("shortens large sums and says when it's an estimate", () => { expect(pay(168_000, 285_000, "USD", "year")).toBe("$168k to $285k a year"); expect(pay(50_000, null, "PLN", "month", true)).toBe("From PLN 50k a month, estimated"); });
  it("says nothing when nothing was published", () => { expect(pay(null, null, "USD", "year")).toBeNull(); expect(pay(10, 20, null, "hour")).toBeNull(); });
});
describe("words and dates", () => {
  it("counts in headlines", () => { expect(counted(1, "thing")).toBe("One thing"); expect(counted(14, "thing")).toBe("14 things"); });
  it("says how long ago", () => { const now = Date.parse("2026-12-30T12:00:00Z"); expect(formatDate("2026-12-30T11:55:00Z", "ago", { now })).toBe("5 minutes ago"); expect(formatDate("2026-12-29T11:00:00Z", "ago", { now })).toBe("yesterday"); });
  it("has one fixed name per country, in order", () => { expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length); expect(countryName("IN")).toBe("India"); expect(countryName("CI")).toBe("Ivory Coast"); });
});
describe("job filters in the address bar", () => {
  it("survive a round trip", () => {
    const f = readFilters({ q: " backend ", country: "IN", workplace: "remote,hybrid", salary: "1200000", currency: "INR", days: "7", sort: "match", page: "3" });
    expect(readFilters(Object.fromEntries(new URLSearchParams(writeFilters(f))))).toEqual(f);
    expect(f).toMatchObject({ q: "backend", workplace: ["remote", "hybrid"], salaryMin: 1_200_000, days: 7, page: 3 });
  });
  it("drop anything that isn't a real choice", () => {
    const f = readFilters({ country: "india'--", workplace: "remote,moon", status: "hacked", days: "-4", page: "NaN", sort: "drop table", salary: "abc" });
    expect(f.workplace).toEqual(["remote"]);
    expect([f.country, f.status, f.days, f.page, f.sort, f.salaryMin]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
  });
  it("can be taken off one at a time", () => {
    const chips = extraFilters({ q: "x", city: "Pune", workplace: ["remote", "hybrid"] });
    expect(chips.map((c) => c.text)).toEqual(["In Pune", "Remote", "Hybrid"]);
    expect(chips[1]!.without).toMatchObject({ q: "x", city: "Pune", workplace: ["hybrid"] });
  });
});
