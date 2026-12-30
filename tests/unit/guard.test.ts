import { expect, it } from "vitest";
import { checkText, describe as say, quoteAppears } from "@/lib/guard";

const claims = new Map([["a", { id: "a", text: "Built the billing API in TypeScript, used by 40 teams. Cut costs by 12%." }], ["b", { id: "b", text: "Python" }]]);
const check = (text: string, ids = ["a"], context = "", o = {}) => checkText(text, ids, claims, context, o).map((v) => `${v.kind}:${v.detail}`);

it("lets through what the evidence says", () => {
  expect(check("I built a billing API that 40 teams use, and cut costs by 12 percent.")).toEqual([]);
  expect(check("I built it in TypeScript.")).toEqual([]);
});
it.each([["Led 12 engineers.", "number:12"], ["Cut costs by 21%.", "number:21%"], ["Used by 4k teams.", "number:4000"], ["Led fifteen people.", "number:15"], ["Doubled revenue.", "number:2"], ["Did you know I led 60 engineers?", "number:60"], ["I cut build time to 9 minutes.", "number:9"]])("stops an invented figure: %s", (text, found) => expect(check(text)).toContain(found));
it.each(["Could I send you two questions?", "Would you have 15 minutes this week?", "Is a 20-minute call possible?", "I'd be glad of a 30 minute chat."])("doesn't mistake a request for a claim: %s", (text) => expect(check(text)).toEqual([]));
it("names a skill only if some claim or the advert has it", () => {
  expect(check("I know Kubernetes.")).toEqual(["skill:Kubernetes"]);
  expect(check("I'd learn Kubernetes.", ["a"], "Kubernetes is a plus")).toEqual([]);
  expect(check("I also write Python.")).toEqual([]);
});
it("wants a claim behind it, and a real one", () => {
  expect(check("I'm a great fit.", [], "", { requireClaim: true })).toEqual(["uncited:I'm a great fit."]);
  expect(check("Fine.", ["made-up"])).toEqual(["unknown_claim:made-up"]);
  expect(say({ kind: "number", detail: "12" })).toBe("the figure 12 isn't in the evidence it cites");
});
it("accepts a quote only if the document has it", () => {
  expect(quoteAppears("Billing API, in TypeScript", "Built the billing API in TypeScript")).toBe(true);
  expect(quoteAppears("led the team", "Built the billing API")).toBe(false);
});
