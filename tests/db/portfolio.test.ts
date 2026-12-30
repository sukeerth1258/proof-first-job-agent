import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, expect, it } from "vitest";
import { db } from "@/server/db";
import { decideClaims } from "@/server/services/proof";
import { getPortfolio, publicImage, publicPortfolio, publishPortfolio, savePortfolio, startPortfolio } from "@/server/services/studio";
import { sql } from "@/server/sql";
import { newUser, testDb } from "../support/pg";
import { person, stubNetwork } from "../support/world";

let pg: PGlite, u: string, claims: Awaited<ReturnType<typeof person>>;
beforeAll(async () => { pg = await testDb(); stubNetwork(); });
beforeEach(async () => { await db.all(sql`delete from portfolios`); u = await newUser(pg); claims = await person(u); });
const mine = async () => (await getPortfolio(u))!;
const picture = async (userId: string) => (await db.one<{ id: string }>(sql`insert into documents (user_id, kind, filename, mime, size_bytes, sha256, storage_path) values (${userId}, 'image', 'me.webp', 'image/webp', 10, 'x', ${`${userId}/x.webp`}) returning id`))!.id;

it("starts from confirmed claims, private, with the email address hidden", async () => {
  await startPortfolio(u);
  const p = await mine();
  expect(p).toMatchObject({ slug: "asha-rao", published: false, content: { name: "Asha Rao", contact: { showEmail: false } } });
  expect(p.content.experience.map((x) => x.claimId)).toEqual([claims.exp]);
  expect(await publicPortfolio(p.slug)).toBeUndefined();
});
it("shows the public only what was last published, and nothing once it's taken down", async () => {
  await startPortfolio(u);
  const p = await mine();
  await publishPortfolio(u, true);
  await savePortfolio(u, { slug: p.slug, template: "studio", content: { ...p.content, name: "Asha R" } });
  expect((await publicPortfolio(p.slug))!.published_content).toMatchObject({ template: p.template, content: { name: "Asha Rao" } });
  expect((await mine()).dirty).toBe(true);
  await publishPortfolio(u, false);
  expect(await publicPortfolio(p.slug)).toBeUndefined();
});
it("won't publish a line the vault doesn't back, or work that's no longer confirmed", async () => {
  await startPortfolio(u);
  const p = await mine();
  await savePortfolio(u, { slug: p.slug, template: p.template, content: { ...p.content, intro: "I raised revenue by 340% with Kubernetes." } });
  await expect(publishPortfolio(u, true)).rejects.toThrow(/isn't backed up/);
  await savePortfolio(u, { slug: p.slug, template: p.template, content: p.content });
  await decideClaims(u, [claims.exp], "reject");
  await expect(publishPortfolio(u, true)).rejects.toThrow(/backed up/);
  await expect(savePortfolio(u, { slug: p.slug, template: p.template, content: p.content })).rejects.toThrow(/no longer a confirmed claim/);
});
it("takes only real web addresses as links, and only one person per address", async () => {
  await startPortfolio(u);
  const p = await mine(), withLinks = (links: string[]) => savePortfolio(u, { slug: p.slug, template: p.template, content: { ...p.content, contact: { ...p.content.contact, links } } });
  await expect(withLinks(["javascript:alert(1)"])).rejects.toThrow();
  await withLinks(["github.com/asha-rao", ""]);
  expect((await mine()).content.contact.links).toEqual(["https://github.com/asha-rao"]);
  const other = await newUser(pg); await person(other); await startPortfolio(other);
  await expect(savePortfolio(other, { slug: p.slug, template: "folio", content: (await getPortfolio(other))!.content })).rejects.toThrow(/using that address/);
});
it("serves a picture only while it's on the published page, and never someone else's", async () => {
  await startPortfolio(u);
  const p = await mine(), img = await picture(u), theirs = await picture(await newUser(pg)), put = (imageId: string | null) => savePortfolio(u, { slug: p.slug, template: p.template, content: { ...p.content, imageId } });
  await put(img);
  await expect(publicImage(p.slug, img)).rejects.toThrow();
  await publishPortfolio(u, true);
  expect(await publicImage(p.slug, img)).toMatchObject({ mime: "image/webp" });
  await put(theirs); await publishPortfolio(u, true);
  await expect(publicImage(p.slug, theirs)).rejects.toThrow();
  await expect(publicImage(p.slug, img)).rejects.toThrow();
});
