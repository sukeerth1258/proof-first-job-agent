import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Marcellus } from "next/font/google";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import "./globals.css";

const body = Hanken_Grotesk({ subsets: ["latin", "latin-ext"], variable: "--font-hanken", display: "swap" });
const display = Marcellus({ weight: "400", subsets: ["latin", "latin-ext"], variable: "--font-marcellus", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Proof First", template: "%s | Proof First" },
  description: "Ten honest applications that reach the right person, instead of 500 that get ignored.",
  robots: { index: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f4ebdd" }, { media: "(prefers-color-scheme: dark)", color: "#1a0b11" }] };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Read on the server, so the page arrives in the right theme and never flashes.
  const theme = (await cookies()).get("theme")?.value, nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" data-theme={theme === "light" || theme === "dark" ? theme : "system"} className={`${body.variable} ${display.variable}`} suppressHydrationWarning>
      <body><Providers nonce={nonce}>{children}</Providers></body>
    </html>
  );
}
