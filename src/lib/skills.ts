/** Canonical skill -> other ways people write it. Extend freely; matching is whole-word. */
const LEXICON: Record<string, string[]> = {
  JavaScript: ["js", "es6", "ecmascript"], TypeScript: ["ts"], Python: [], Java: [], "C++": ["cpp"], "C#": ["csharp", "c sharp"],
  Go: ["golang"], Rust: [], Ruby: [], PHP: [], Kotlin: [], Swift: [], Scala: [], R: [], MATLAB: [], Dart: [], Elixir: [],
  SQL: [], HTML: ["html5"], CSS: ["css3"], Bash: ["shell scripting"], Solidity: [],
  React: ["react.js", "reactjs"], "Next.js": ["nextjs"], "Vue.js": ["vue", "vuejs"], Angular: ["angularjs"], Svelte: [],
  "Node.js": ["nodejs", "node"], Express: ["express.js", "expressjs"], Django: [], Flask: [], FastAPI: [], "Spring Boot": ["spring"],
  "Ruby on Rails": ["rails"], ".NET": ["dotnet", "asp.net"], Laravel: [], "Tailwind CSS": ["tailwind", "tailwindcss"], Redux: [],
  "React Native": [], Flutter: [], Android: [], iOS: [], GraphQL: [], "REST APIs": ["rest api", "restful", "rest"], gRPC: [],
  WebSockets: ["websocket"], Microservices: ["microservice"], "Distributed systems": ["distributed system"], "System design": [],
  PostgreSQL: ["postgres"], MySQL: [], MongoDB: ["mongo"], Redis: [], Elasticsearch: ["elastic search"], Kafka: ["apache kafka"],
  RabbitMQ: [], Cassandra: [], DynamoDB: [], Snowflake: [], BigQuery: [], Redshift: [], Supabase: [], Firebase: [],
  AWS: ["amazon web services"], Azure: ["microsoft azure"], "Google Cloud": ["gcp", "google cloud platform"], Docker: [], Kubernetes: ["k8s"],
  Terraform: [], Ansible: [], Jenkins: [], "CI/CD": ["ci cd", "continuous integration"], "GitHub Actions": [], Git: [], Linux: [],
  Prometheus: [], Grafana: [], Datadog: [], Observability: [], DevOps: [], SRE: ["site reliability engineering"], Networking: [],
  "Machine learning": ["ml"], "Deep learning": [], "Natural language processing": ["nlp"], "Computer vision": [], PyTorch: [], TensorFlow: [],
  "Scikit-learn": ["sklearn", "scikit learn"], Pandas: [], NumPy: [], Spark: ["apache spark", "pyspark"], Airflow: ["apache airflow"], dbt: [],
  LLMs: ["llm", "large language models", "large language model"], "Prompt engineering": [], RAG: ["retrieval augmented generation"], LangChain: [],
  "Generative AI": ["genai", "gen ai"], "Reinforcement learning": [], MLOps: [], CUDA: [], "Data engineering": [], ETL: ["elt"],
  "Data analysis": ["data analytics"], Statistics: [], "A/B testing": ["ab testing", "experimentation"], "Data modelling": ["data modeling"],
  Tableau: [], "Power BI": ["powerbi"], Looker: [], Excel: ["microsoft excel"], "Google Analytics": ["ga4"], Mixpanel: [], Amplitude: [],
  Figma: [], Sketch: [], "Adobe Photoshop": ["photoshop"], "Adobe Illustrator": ["illustrator"], "After Effects": [], "Premiere Pro": [],
  "User research": ["ux research"], Prototyping: ["prototypes"], "Design systems": ["design system"], "Interaction design": [], "Visual design": [],
  Accessibility: ["wcag", "a11y"], "UX design": ["user experience"], "UI design": ["user interface design"], "Graphic design": [], Branding: [],
  SEO: ["search engine optimization", "search engine optimisation"], SEM: ["search engine marketing"], "Google Ads": ["adwords"], "Meta Ads": ["facebook ads"],
  "Content marketing": [], Copywriting: [], "Email marketing": [], "Social media marketing": ["social media"], "Performance marketing": [], "Growth marketing": [],
  "Product marketing": [], "Marketing automation": [], HubSpot: [], Salesforce: [], CRM: [], "Affiliate marketing": [], "Influencer marketing": [],
  "Product management": [], "Product strategy": [], Roadmapping: ["roadmaps", "roadmap"], Agile: [], Scrum: [], Jira: [], "Project management": [],
  "Stakeholder management": [], "Program management": ["programme management"], "Market research": [], "Business analysis": [],
  "B2B sales": ["b2b"], "Account management": [], "Lead generation": [], Negotiation: [], "Business development": [], "Cold calling": [], "Solution selling": [],
  "Customer success": [], "Customer support": [], Accounting: [], "Financial modelling": ["financial modeling"], "Financial analysis": [], Forecasting: [],
  Budgeting: [], Auditing: ["audit"], Taxation: ["gst"], Tally: [], SAP: [], "Quantitative analysis": [], "Risk management": [], Compliance: [],
  "Supply chain": [], Logistics: [], Procurement: [], "Operations management": [], "Process improvement": ["six sigma"], Recruiting: ["recruitment", "talent acquisition"],
  "Cyber security": ["cybersecurity", "information security"], "Penetration testing": ["pentesting"], OAuth: ["oauth2"], Cryptography: [], Blockchain: ["web3"],
  "Embedded systems": ["embedded"], IoT: [], Robotics: ["ros"], CAD: ["autocad", "solidworks"], Verilog: ["systemverilog"], FPGA: [],
  "Test automation": ["automation testing"], Selenium: [], Playwright: [], Cypress: [], Jest: [], "Manual testing": [], QA: ["quality assurance"],
  "Technical writing": [], "Public speaking": [], Leadership: [], Mentoring: ["mentorship"], Communication: ["communication skills"],
};
// Words too common to trust in prose; these need capitals, or an explicit list, to count.
const CASE_SENSITIVE = new Set(["Go", "R", "Swift", "Express", "Spark", "Sketch", "Rust", "Ruby", "Dart", "Git", "Excel", "Looker", "Amplitude", "Scala", "Flask", "Jest", "Tally", "Cypress", "Snowflake", "Elixir", "React", "CAD", "SAP", "Angular", "dbt"]);
// Fine as something a person types into a skills box, too ambiguous to spot in prose.
const INPUT_ONLY = new Set(["node", "rest", "spring", "rails", "embedded", "audit", "ros", "gst", "r"]);
const ACRONYMS = new Set(["js", "ts", "ml"]);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const bounded = (s: string, flags: string) => new RegExp(`(?<![\\p{L}\\p{N}+#.-])${esc(s)}(?![\\p{L}\\p{N}+#]|\\.[\\p{L}])`, flags);
// These are also ordinary verbs, so "Express yourself" at the start of a sentence doesn't count.
const VERBS = new Set(["Go", "Express", "React", "Excel", "Spark", "Sketch"]);
const strict = (name: string) =>
  VERBS.has(name) ? new RegExp(`${bounded(name, "").source}(?!(?<=(?:^|[.!?]\\s)${name}) (?!and |or |experience|developer|engineer|skills|programming|framework)[a-z])`, "mu") : bounded(name, "u");
const patterns = Object.entries(LEXICON).map(([name, aliases]) => ({
  name,
  tests: [
    // "R" on its own is usually an initial, so it needs a list or "in R" around it.
    name === "R" ? /(?<=[,/(] ?|\b(?:in|using|with) )R(?=[,/) ]|$)/u : CASE_SENSITIVE.has(name) ? strict(name) : bounded(name, "iu"),
    ...aliases.filter((a) => !INPUT_ONLY.has(a)).map((a) => (ACRONYMS.has(a) ? bounded(a.toUpperCase(), "u") : bounded(a, "iu"))),
  ],
}));
const byAlias = new Map<string, string>();
for (const [n, a] of Object.entries(LEXICON)) for (const x of [n, ...a]) byAlias.set(x.toLowerCase(), n);

export const canonicalSkill = (s: string) => byAlias.get(s.trim().toLowerCase()) ?? s.trim();

export function findSkills(text: string, extra: string[] = []): string[] {
  const found = new Set<string>();
  for (const p of patterns) if (p.tests.some((t) => t.test(text))) found.add(p.name);
  for (const e of extra) {
    const c = canonicalSkill(e);
    if (!found.has(c) && c.length > 2 && !LEXICON[c] && bounded(c, "iu").test(text)) found.add(c);
  }
  return [...found];
}

const OPTIONAL_HEADING = /^(nice[- ]to[- ]have|bonus|preferred|good to have|pluses?|extra credit|desirable|it'?s a plus|ideally)/i;
const OPTIONAL_INLINE = /\b(nice to have|a plus|preferred|bonus|good to have|is an advantage|desirable)\b/i;
/** Splits a description's skills into those it asks for and those it would like. */
export function jobSkills(description: string, extra: string[] = []): { required: string[]; preferred: string[] } {
  let optional = false;
  const req: string[] = [], pref: string[] = [];
  for (const line of description.split("\n")) {
    const isHeading = line.length > 0 && line.length < 90 && !line.startsWith("•");
    if (isHeading) optional = OPTIONAL_HEADING.test(line.trim()) || (OPTIONAL_INLINE.test(line) && /[:?]?$/.test(line) && line.length < 50);
    (optional || OPTIONAL_INLINE.test(line) ? pref : req).push(line);
  }
  const required = findSkills(req.join("\n"), extra);
  return { required, preferred: findSkills(pref.join("\n"), extra).filter((s) => !required.includes(s)) };
}
