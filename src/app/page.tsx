import Link from "next/link";
import { Backdrop } from "@/components/backdrop";
import { Demo } from "@/components/demo";
import { SealMark } from "@/components/seal";
import { ThemeSwitch } from "@/components/theme";
import { ButtonLink } from "@/components/ui";
import { cx, money } from "@/lib/format";
import { viewer } from "@/server/auth";
import { listPlans } from "@/server/services/billing";

const PATH = [
  ["Discover", "Search employers’ own job boards and licensed job sites together. You see which were checked, when, and which didn’t answer."],
  ["Research", "Find out who runs the team you’d join, where that was published, and whether their email address really works."],
  ["Prove and write", "Tell us what you’ve done and back it up. Resumes and letters use only what you’ve confirmed."],
  ["Act", "Read the whole application, then press your seal. It goes to the employer’s own form or out through your own Gmail."],
  ["Track", "See what was sent, word for word. Get reminded to follow up, and practise for the interview."],
] as const;
const WONT = [
  ["Invent anything.", "If nothing you’ve confirmed supports a sentence, it’s flagged and the application can’t be approved."],
  ["Guess and call it fact.", "A guessed email address says it’s a guess. An application counts as submitted only once the employer’s site confirms it."],
  ["Send behind your back.", "No application, email or follow-up goes out on a timer. One switch stops everything."],
  ["Dodge the rules.", "It doesn’t get around CAPTCHAs or logins, and it doesn’t automate LinkedIn. Where a site wants a person, it opens the page and hands you everything you need."],
] as const;
const CREDIT = { application_packs: "application packs", emails: "emails", contact_lookups: "contact lookups", ai_documents: "documents written with Claude" } as const;

export default async function Home() {
  const [v, plans] = await Promise.all([viewer().catch(() => null), listPlans().then((p) => p.filter((x) => x.active), () => [])]);
  const go = v ? <ButtonLink href="/dashboard" tone="solid">Open your dashboard</ButtonLink> : <><ButtonLink href="/sign-up" tone="solid">Create your account</ButtonLink><ButtonLink href="/sign-in" tone="quiet">Sign in</ButtonLink></>;
  return (
    <div className="relative isolate">
      <Backdrop fixed="home" />
      <header className="flex items-center justify-between gap-4 px-5 py-5 sm:px-10 lg:px-16"><span className="flex items-center gap-2.5 font-display text-xl"><SealMark size={34} />Proof First</span><ThemeSwitch /></header>
      <main>
        <section className="grid items-center gap-x-10 gap-y-14 px-5 pt-10 pb-24 sm:px-10 lg:min-h-[calc(100dvh-6rem)] lg:grid-cols-[minmax(0,1.25fr)_minmax(0,27rem)] lg:px-16 lg:pt-4 xl:gap-x-24">
          <div>
            <h1 className="font-display text-[clamp(2.7rem,1.2rem+6.1vw,6.6rem)] leading-[0.98] tracking-[-0.03em] text-balance">Ten honest applications that reach the right person.</h1>
            <p className="mt-8 max-w-[46ch] text-[1.18rem] text-soft">Not 500 that get ignored. Find jobs that really exist, write to the people who decide, and say only what you can back up. You approve every word before it goes.</p>
            <div className="mt-8 flex flex-wrap gap-2.5">{go}</div>
          </div>
          <Demo />
        </section>

        <section aria-labelledby="path" className="px-5 pb-28 sm:px-10 lg:px-16">
          <h2 id="path" className="display-2 mb-12 max-w-[18ch]">From a job advert to an interview</h2>
          <ol className="relative grid gap-10 border-l border-line-strong pl-8 sm:pl-12">{PATH.map(([name, text], i) => (
            <li key={name} className={cx("relative grid gap-x-10 gap-y-2 lg:grid-cols-[17rem_minmax(0,46ch)]", ["", "lg:ml-14", "lg:ml-28", "lg:ml-42", "lg:ml-56"][i])}>
              <SealMark size={26} className={cx("absolute top-1.5 -left-[calc(2rem+13px)] sm:-left-[calc(3rem+13px)]", ["", "lg:-left-[calc(6.5rem+13px)]", "lg:-left-[calc(10rem+13px)]", "lg:-left-[calc(13.5rem+13px)]", "lg:-left-[calc(17rem+13px)]"][i])} />
              <h3 className="display-2 !text-[1.9rem]">{name}</h3><p className="pt-1.5 text-soft">{text}</p>
            </li>
          ))}</ol>
        </section>

        <section aria-labelledby="wont" className="deep border-x-0 px-5 py-20 sm:px-10 lg:px-16 lg:py-28">
          <h2 id="wont" className="mb-14 text-[1.25rem] text-soft">What it won’t do</h2>
          <dl className="grid gap-y-14 lg:grid-cols-12">{WONT.map(([t, d], i) => <div key={t} className={["lg:col-span-7", "lg:col-span-6 lg:col-start-6", "lg:col-span-7 lg:col-start-2", "lg:col-span-6 lg:col-start-7"][i]}><dt className="display-1">{t}</dt><dd className="mt-4 max-w-[52ch] text-soft">{d}</dd></div>)}</dl>
        </section>

        {plans.length > 0 && (
          <section aria-labelledby="price" className="grid gap-x-16 gap-y-10 px-5 py-24 sm:px-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:px-16">
            <h2 id="price" className="display-2 max-w-[12ch]">Start free. Pay when you need more.</h2>
            <div className="glass fold divide-y">{plans.map((p) => (
              <div key={p.id} className="grid gap-x-8 gap-y-3 p-6 sm:grid-cols-[11rem_1fr] sm:p-8"><div><h3 className="title">{p.name}</h3><p className="tnum font-display text-[2.1rem] leading-tight">{money(p.price_minor, p.currency)}</p>{p.price_minor > 0 && <p className="small text-soft">a month</p>}</div>
                <div><p className="mb-3">{p.description}</p><ul className="small grid gap-x-6 gap-y-1 text-soft sm:grid-cols-2">{(Object.keys(CREDIT) as (keyof typeof CREDIT)[]).map((k) => <li key={k}><span className="tnum font-semibold text-ink">{p.allowances[k]}</span> {CREDIT[k]}</li>)}</ul></div></div>
            ))}</div>
          </section>
        )}
        <section className="px-5 pt-10 pb-28 sm:px-10 lg:px-16"><p className="display-1 max-w-[16ch]">Begin with one job you really want.</p><div className="mt-8 flex flex-wrap gap-2.5">{go}</div></section>
      </main>
      <footer className="small flex flex-wrap gap-x-6 gap-y-2 border-t px-5 py-7 text-soft sm:px-10 lg:px-16"><Link href="/privacy" className="link">Privacy</Link><Link href="/terms" className="link">Terms</Link></footer>
    </div>
  );
}
