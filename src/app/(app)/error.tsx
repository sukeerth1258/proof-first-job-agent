"use client";
import { Problem } from "@/components/problem";

export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) { return <Problem error={error} retry={retry} />; }
