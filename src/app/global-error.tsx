"use client";
import { Problem } from "@/components/problem";
import "./globals.css";

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) { return <html lang="en" data-theme="system"><body><main className="px-6 py-16 sm:px-12"><Problem error={error} retry={retry} home="/" /></main></body></html>; }
