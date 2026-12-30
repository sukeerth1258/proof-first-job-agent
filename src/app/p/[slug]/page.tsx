import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PortfolioView } from "@/components/portfolio-view";
import { publicPortfolio } from "@/server/services/studio";

const find = cache(async (slug: string) => (/^[a-z0-9-]{3,40}$/.test(slug) ? publicPortfolio(slug) : undefined));
export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  const p = await find((await params).slug), c = p?.published_content.content;
  return c ? { title: { absolute: c.name || "Portfolio" }, description: c.headline || undefined, robots: { index: false, follow: false } } : { title: "Page not found" };
}
/** The page its owner published. It changes only when they publish again. */
export default async function PublicPortfolio({ params }: PageProps<"/p/[slug]">) {
  const { slug } = await params, p = await find(slug);
  if (!p) notFound();
  return <main className="flex min-h-dvh flex-col [&>article]:flex-1"><PortfolioView content={p.published_content.content} template={p.published_content.template} src={(id) => `/p/${slug}/image/${id}`} /></main>;
}
