/** Made-up accounts for the test site only. They don't exist anywhere else. */
export const SAMPLE_PASSWORD = "sample-only-on-this-computer";
export const SAMPLE_USERS = {
  person: { email: "sample@example.test", name: "Meera Sample", about: "has something on every screen" },
  admin: { email: "admin@example.test", name: "Sample Admin", about: "an administrator" },
  fresh: { email: "fresh@example.test", name: "Fresh Sample", about: "has just signed up" },
  suspended: { email: "suspended@example.test", name: "Suspended Sample", about: "suspended" },
} as const;
/** Each browser test file gets a filled account of its own, so the files can run side by side. */
export const COPIES = ["apply", "email", "write", "research", "track", "money", "settings", "guest"] as const;
export type Account = keyof typeof SAMPLE_USERS | (typeof COPIES)[number];
export const emailOf = (a: Account) => (a in SAMPLE_USERS ? SAMPLE_USERS[a as keyof typeof SAMPLE_USERS].email : `${a}@example.test`);
