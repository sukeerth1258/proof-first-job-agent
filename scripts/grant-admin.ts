/** npm run admin:grant -- you@example.com   (add --revoke to take it away) */
import { db, driver } from "@/server/db";
import { audit } from "@/server/ops";
import { sql } from "@/server/sql";

const email = process.argv.slice(2).find((a) => a.includes("@"))?.toLowerCase(), revoke = process.argv.includes("--revoke");
if (!email) throw new Error("Give the email address of an account that has already signed up.");
const u = await db.one<{ id: string }>(sql`update users set role = ${revoke ? "user" : "admin"} where lower(email) = ${email} returning id`);
if (u) await audit("system", revoke ? "admin.revoked" : "admin.granted", { userId: u.id });
console.log(u ? `${email} is ${revoke ? "no longer" : "now"} an administrator.` : `Nobody has signed up as ${email}.`);
await driver().close();
