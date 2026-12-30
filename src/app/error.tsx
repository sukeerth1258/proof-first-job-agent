"use client";
import { Problem } from "@/components/problem";

export default function PublicError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) { return <main className="px-6 py-16 sm:px-12"><Problem error={error} retry={retry} home="/" /></main>; }
