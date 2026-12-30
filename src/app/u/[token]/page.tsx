import type { Metadata } from "next";
import { Plain } from "@/components/plain";
import { readOptOut } from "@/server/services/email";
import { Stop } from "./stop";

export const metadata: Metadata = {
  title: "Stop emails", robots: { index: false, follow: false },
  // Keeps the link from other sites. "no-referrer" would also hide where the form came from, and it would be refused.
  referrer: "same-origin",
};
/** Opening the link changes nothing by itself: mail scanners open links too. */
export default async function OptOut({ params }: PageProps<"/u/[token]">) {
  const token = decodeURIComponent((await params).token);
  if (!readOptOut(token)) return <Plain title="This link doesn’t work"><p>Part of it may have been cut off. Open it again from the email, or copy the whole address into your browser.</p><p>You can also just reply to the person who wrote to you and ask them to stop.</p></Plain>;
  return <Plain title="Would you rather not get these?"><p>Someone looking for work wrote to you using this site. If you’d like it to stop, press the button. It covers everyone who uses the site, not only them, and you don’t need an account.</p><Stop token={token} /><p className="small text-soft">We keep a scrambled copy of your address, only so we can refuse to write to it.</p></Plain>;
}
