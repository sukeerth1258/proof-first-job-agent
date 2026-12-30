import { Download } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Arrived } from "@/components/arrived";
import { GmailState } from "@/components/gmail";
import { ThemeSwitch } from "@/components/theme";
import { buttonClass, Masthead, Note } from "@/components/ui";
import { When } from "@/components/when";
import { requireViewer } from "@/server/auth";
import { word } from "@/server/page";
import { stopState } from "@/server/services/account";
import { gmailStatus } from "@/server/services/email";
import { getProfile } from "@/server/services/profile";
import { extensionStatus } from "@/server/services/submission";
import { DeleteAccount, DisconnectGmail, Pair, StopSwitch } from "./controls";

export const metadata = { title: "Settings" };
const WRONG: Record<string, string> = {
  declined: "You didn’t give permission, so nothing was connected.", failed: "Google didn’t finish connecting. Try once more.", gmail_expired: "That took too long, so the link ran out. Start again.",
  gmail_scope: "Google connected, but the box that allows sending wasn’t ticked. Connect again and leave it ticked.", gmail_incomplete: "Google didn’t give us lasting permission. Connect again to fix it.",
};
export default async function Settings({ searchParams }: PageProps<"/settings">) {
  const v = await requireViewer(), code = word((await searchParams).gmail, 40), [g, ext, stop, { preferences }] = await Promise.all([gmailStatus(v.userId), extensionStatus(v.userId), stopState(v.userId), getProfile(v.userId)]);
  const connected = !!g.account && g.status !== "revoked";
  return (
    <>
      <Arrived code={code} say={{ connected: "Gmail is connected" }} />
      <Masthead title="You’re in charge of all of it.">Signed in as <span className="text-ink [overflow-wrap:anywhere]">{v.email}</span>.</Masthead>
      <div className="glass fold divide-y px-5 sm:px-8">
        <Part id="gmail" title="Gmail">
          {code && WRONG[code] && !connected && <Note tone="alarm" role="alert" className="mb-5">{WRONG[code]}</Note>}
          <GmailState g={g} />
          <div className="mt-4 grid gap-3 pl-9 text-soft"><p>Sending is the only permission we ask Google for, so you tell us when someone replies.</p><p>Up to {preferences.daily_email_limit} emails in 24 hours. <Link href="/profile#looking" className="link">Change the limit</Link></p>{g.account && <div><DisconnectGmail /></div>}</div>
        </Part>
        <Part id="extension" title="Browser helper">
          <p>A Chrome extension that fills in Greenhouse, Lever and Ashby forms with what you’ve approved. You check the page and press their button yourself.</p>
          <ol className="my-4 grid list-decimal gap-1.5 pl-5 text-soft"><li>Get the <code>extension/dist</code> folder from whoever runs this site.</li><li>In Chrome, open <code>chrome://extensions</code> and switch on Developer mode.</li><li>Choose Load unpacked, then pick that folder.</li><li>Make a code here and paste it into the helper.</li></ol>
          {ext && <p className="mb-4">Connected <When at={ext.created_at} as="date" />, {ext.last_used_at ? <>last used <When at={ext.last_used_at} /></> : "not used yet"}. The code runs out on <When at={ext.expires_at} as="date" />.</p>}
          <Pair paired={!!ext} />
        </Part>
        <Part id="theme" title="Theme"><ThemeSwitch signedIn labels /></Part>
        <Part id="stop" title="Stop everything"><p className="mb-4 text-soft">Pauses every email and application, including any that are about to leave. You can still read and edit.</p><StopSwitch on={stop.mine} />{stop.everyone && <Note className="mt-4">Sending is also paused for everyone at the moment.</Note>}</Part>
        <Part id="password" title="Password"><p className="mb-4 text-soft">Choosing a new one signs you out everywhere else.</p><Link href="/reset-password" className={buttonClass({})}>Choose a new password</Link></Part>
        <Part id="data" title="Your data">
          <p className="mb-4 text-soft">Everything we hold about you, in one file. Your uploads can be downloaded from your proof vault.</p><a href="/api/export/account/me" download className={buttonClass({})}><Download size={17} aria-hidden="true" />Download my data</a>
          <div className="mt-9 border-t pt-7"><h3 className="title-sm">Delete your account</h3><p className="mt-1.5 mb-4 max-w-prose text-soft">Your profile, proof, documents, applications and history go for good, and Gmail is disconnected. Employers keep whatever you’ve already sent them. Cancel a paid plan first.</p><DeleteAccount /></div>
        </Part>
      </div>
    </>
  );
}
const Part = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => <section id={id} aria-labelledby={`${id}-h`} className="grid gap-x-12 gap-y-4 py-9 lg:grid-cols-[16rem_minmax(0,1fr)]"><h2 id={`${id}-h`} className="title">{title}</h2><div className="min-w-0 max-w-2xl">{children}</div></section>;
