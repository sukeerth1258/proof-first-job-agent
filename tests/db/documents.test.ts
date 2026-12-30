import type { PGlite } from "@electric-sql/pglite";
import { Document, Packer, Paragraph } from "docx";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { setAiTransport } from "@/server/ai/client";
import { db } from "@/server/db";
import { ProviderError } from "@/server/errors";
import { extractDocument } from "@/server/services/documents";
import { sql } from "@/server/sql";
import { newUser, testDb } from "../support/pg";
import { credits } from "../support/world";

const file = vi.hoisted(() => ({ bytes: new Uint8Array() }));
vi.mock("@/server/storage", () => ({ supabaseAdmin: () => ({ storage: { from: () => ({ download: async () => ({ data: new Blob([file.bytes as BlobPart]), error: null }) }) } }) }));

let pg: PGlite, u: string, id: string;
beforeAll(async () => {
  pg = await testDb();
  file.bytes = new Uint8Array(await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("Asha Rao, backend engineer. Built billing services with PostgreSQL and TypeScript for four years.")] }] })));
});
beforeEach(async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key"); (await import("@/server/env")).resetEnvForTests();
  u = await newUser(pg);
  id = (await db.one<{ id: string }>(sql`insert into documents (user_id, kind, filename, mime, size_bytes, sha256, storage_path, extraction_status) values (${u}, 'resume_upload', 'cv.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 10, 'x', ${`${u}/cv`}, 'queued') returning id`))!.id;
});
afterEach(async () => { setAiTransport(undefined); vi.unstubAllEnvs(); (await import("@/server/env")).resetEnvForTests(); });
const state = async () => (await db.one<{ extraction_status: string; extraction_error: string | null }>(sql`select extraction_status, extraction_error from documents where id = ${id}`))!;
const claude = (e: Error) => setAiTransport((async () => { throw e; }) as never);

it("still picks out skills when Claude refuses, says so, and gives the credit back", async () => {
  claude(new ProviderError("Claude", "Claude isn't available on this site right now.", false, 400));
  await extractDocument(id, false);
  const s = await state();
  expect(s.extraction_status).toBe("done"); expect(s.extraction_error).toContain("only picked out skills");
  expect((await db.all<{ title: string; status: string }>(sql`select title, status from claims where user_id = ${u} order by title`))).toEqual([{ title: "PostgreSQL", status: "unverified" }, { title: "TypeScript", status: "unverified" }]);
  expect((await db.one<{ body: string }>(sql`select body from notifications where user_id = ${u}`))!.body).toContain("only picked out skills");
  expect(await credits(u, "ai_documents")).toBe(0);
});
it("tries again first when Claude is only busy", async () => {
  claude(new ProviderError("Claude", "Claude is busy.", true, 429));
  await expect(extractDocument(id, false)).rejects.toThrow("busy");
  await extractDocument(id, true);
  expect((await state()).extraction_status).toBe("done");
});
