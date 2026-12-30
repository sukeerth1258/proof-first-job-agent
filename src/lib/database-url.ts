/** Anything beyond this computer is encrypted, unless the address itself says how with `sslmode`. */
export function databaseSsl(url: string): { ssl?: "require" } {
  const u = new URL(url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  return local || u.searchParams.has("sslmode") ? {} : { ssl: "require" };
}
