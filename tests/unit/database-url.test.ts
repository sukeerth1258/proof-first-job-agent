import { expect, it } from "vitest";
import { databaseSsl } from "@/lib/database-url";

it("encrypts every connection that leaves this computer", () => {
  expect(databaseSsl("postgres://u:p@aws-0-x.pooler.supabase.com:6543/postgres")).toEqual({ ssl: "require" });
  expect(databaseSsl("postgres://u:p@127.0.0.1:54322/postgres")).toEqual({});
  expect(databaseSsl("postgres://u:p@localhost/postgres")).toEqual({});
  // A stricter choice in the address is left alone.
  expect(databaseSsl("postgres://u:p@db.example.com/postgres?sslmode=verify-full")).toEqual({});
});
