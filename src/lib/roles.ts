export const FAMILIES = ["engineering", "ai", "data", "marketing", "design", "sales", "product", "operations", "finance", "people", "general"] as const;
export type Family = (typeof FAMILIES)[number];
export const FAMILY_NAME: Record<Family, string> = {
  engineering: "Engineering", ai: "AI and research", data: "Data", marketing: "Marketing", design: "Design", sales: "Sales", product: "Product", operations: "Operations", finance: "Finance", people: "People and hiring", general: "Any department",
};

const RULES: [Family, RegExp][] = [
  ["ai", /\b(ai|ml|machine learning|artificial intelligence|deep learning|nlp|computer vision|llm|research scientist|applied scientist)\b/i],
  ["data", /\b(data (scien|analy|engineer)|analytics|business intelligence|\bbi\b)/i],
  ["design", /\b(design(er)?|ux|ui|creative|illustrator|art director)\b/i],
  ["product", /\bproduct (manager|management|owner|lead|director)|head of product|\bpm\b/i],
  ["marketing", /\b(marketing|growth|seo|sem|content|brand|social media|communications|copywriter|demand generation)\b/i],
  ["sales", /\b(sales|account executive|account manager|business development|\bbdr\b|\bsdr\b|partnerships|revenue)\b/i],
  ["people", /\b(recruit|talent|human resources|\bhr\b|people (ops|operations|partner))/i],
  ["finance", /\b(financ|account(ant|ing)|audit|treasury|tax|controller|fp&a)/i],
  ["engineering", /\b(engineer|developer|software|sre|devops|programmer|architect|full.?stack|front.?end|back.?end|security|infrastructure|\bqa\b|\bsdet\b|\bit\b)\b/i],
  ["operations", /\b(operations|\bops\b|supply chain|logistics|procurement|program manager|project manager|customer (success|support))\b/i],
];
export function familyOf(title: string, department?: string | null): Family {
  // "Software engineer, growth" is an engineering job; the role noun beats the team name.
  const main = title.split(/[,(|–]| - /)[0]!;
  const eng = /\b(engineer|developer|programmer|sre|devops)\b/i.test(main) && !/\b(sales|solutions?|support|customer) engineer/i.test(main);
  for (const t of [main, title, department ?? ""]) {
    const hit = RULES.find(([f, re]) => re.test(t) && !(eng && !["ai", "data", "engineering"].includes(f)))?.[0];
    if (hit) return hit;
  }
  return "general";
}

// Tier 1: leads the department. Tier 2: manages within it.
const LEADS: Record<Family, { lead: RegExp; manager: RegExp; hint: string[] }> = {
  engineering: { lead: /\b(cto|chief technology officer|vp,? (of )?engineering|vice president,? (of )?engineering|head of (engineering|technology|software|platform|infrastructure)|director of engineering|engineering director)\b/i, manager: /\b(engineering manager|tech(nical)? lead|software (development )?manager|director.*engineer)/i, hint: ["CTO", "VP of Engineering", "Head of Engineering", "Engineering Manager"] },
  ai: { lead: /\b(cto|chief (technology|ai|scientist)( officer)?|head of (ai|ml|machine learning|research|engineering)|vp,? (of )?(ai|engineering|research)|director of (ai|machine learning|research))\b/i, manager: /\b((ai|ml|machine learning|research|applied science).*(manager|lead)|engineering manager)/i, hint: ["Head of AI", "CTO", "AI Engineering Manager"] },
  data: { lead: /\b(chief data officer|cdo|head of (data|analytics)|vp,? (of )?(data|analytics)|director of (data|analytics)|cto|chief technology officer)\b/i, manager: /\b(data|analytics).*(manager|lead)/i, hint: ["Head of Data", "Chief Data Officer", "Analytics Manager"] },
  marketing: { lead: /\b(cmo|chief marketing officer|head of (digital |growth |brand )?(marketing|growth|brand|content)|vp,? (of )?(marketing|growth)|marketing director|director of (marketing|growth))\b/i, manager: /\b(marketing|growth|brand|content|seo).*(manager|lead)/i, hint: ["CMO", "Head of Marketing", "Marketing Manager"] },
  design: { lead: /\b(chief design officer|head of (design|ux|creative)|vp,? (of )?design|design director|creative director|director of design)\b/i, manager: /\b(design|ux|creative).*(manager|lead)/i, hint: ["Head of Design", "Creative Director", "Design Manager"] },
  product: { lead: /\b(cpo|chief product officer|head of product|vp,? (of )?product|product director|director of product)\b/i, manager: /\b(group product manager|product lead|senior product manager)\b/i, hint: ["Chief Product Officer", "Head of Product", "Group Product Manager"] },
  sales: { lead: /\b(cro|chief (revenue|sales|commercial|business) officer|head of (sales|business development|partnerships|revenue)|vp,? (of )?(sales|business development|revenue)|sales director|director of (sales|business development))\b/i, manager: /\b(sales|business development|account|partnerships).*(manager|lead)/i, hint: ["VP Sales", "Head of Sales", "Sales Director"] },
  operations: { lead: /\b(coo|chief operat(ing|ions) officer|head of (operations|supply chain|support|customer success)|vp,? (of )?operations|operations director|director of operations)\b/i, manager: /\b(operations|supply chain|logistics|support|customer success).*(manager|lead)/i, hint: ["COO", "Head of Operations", "Operations Manager"] },
  finance: { lead: /\b(cfo|chief financial officer|head of finance|vp,? (of )?finance|finance director|director of finance)\b/i, manager: /\b(finance|accounting|fp&a|financial).*(manager|controller|lead)/i, hint: ["CFO", "Head of Finance", "Finance Manager"] },
  people: { lead: /\b(chief (people|human resources) officer|chro|head of (people|hr|talent|human resources)|vp,? (of )?(people|hr|talent)|director of (people|hr|talent))\b/i, manager: /\b(hr|people|talent|recruiting).*(manager|partner|lead)/i, hint: ["Head of People", "HR Manager"] },
  general: { lead: /(?!)/, manager: /(?!)/, hint: ["Hiring Manager", "Recruiter", "HR Manager"] },
};
const FOUNDER = /\b(co-?founder|founder|ceo|chief executive( officer)?|managing director|president|owner)\b/i;
const HIRING = /\b(recruit(er|ing|ment)|talent( acquisition)?|human resources|\bhr\b|people (ops|operations|partner)|hiring manager)\b/i;
const FAMILY_LABEL: Record<Family, string> = { engineering: "engineering", ai: "AI", data: "data", marketing: "marketing", design: "design", product: "product", sales: "sales", operations: "operations", finance: "finance", people: "people", general: "general" };

export interface Relevance { tier: 1 | 2 | 3 | 4; reason: string }
/** Department lead, then its managers, then founders and the CEO, then recruiting. */
export function relevance(contactTitle: string | null, family: Family): Relevance | null {
  if (!contactTitle || /\b(former|ex-|previous|emeritus|advisor|board member|intern|assistant to)\b/i.test(contactTitle)) return null;
  const f = LEADS[family], label = FAMILY_LABEL[family];
  // "Engineering Head" is the same job as "Head of Engineering", and the usual wording in India.
  const turned = contactTitle.replace(/^(.{2,40}?)\s+head\b.*$/i, "Head of $1");
  if (f.lead.test(contactTitle) || f.lead.test(turned)) return { tier: 1, reason: `As ${contactTitle}, they lead the area this ${label} role sits in.` };
  if (f.manager.test(contactTitle)) return { tier: 2, reason: `As ${contactTitle}, they manage people in ${label}.` };
  if (family === "general" && HIRING.test(contactTitle)) return { tier: 1, reason: `As ${contactTitle}, they handle hiring.` };
  if (FOUNDER.test(contactTitle)) return { tier: 3, reason: `As ${contactTitle}, they run the company. We didn't find someone closer to this role.` };
  if (HIRING.test(contactTitle)) return { tier: 4, reason: `As ${contactTitle}, they handle hiring across the company.` };
  return null;
}
export const targetTitles = (family: Family) => LEADS[family].hint;
