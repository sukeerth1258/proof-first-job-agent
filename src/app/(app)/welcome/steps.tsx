"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sheet } from "@/components/dialog";
import { Importer } from "@/components/importer";
import { SealMark } from "@/components/seal";
import { useAct } from "@/components/toast";
import { Button, ButtonLink } from "@/components/ui";
import { cx, plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import type { Preferences, Profile } from "@/server/services/profile";
import { DetailsForm, PreferencesForm } from "../profile/forms";
import { ClaimForm } from "../proof/claim-form";

const STEPS = ["About you", "What you’ve done", "What you’re after"];
export function StepList({ at }: { at: number }) {
  return (
    <ol className="flex gap-6 lg:grid lg:gap-4" aria-label="Setting up">
      {STEPS.map((s, i) => <li key={s} aria-current={i + 1 === at ? "step" : undefined} className={cx("flex items-center gap-3", i + 1 === at ? "font-semibold" : "text-soft")}>
        {i + 1 < at ? <SealMark size={30} /> : <span className={cx("grid size-[30px] place-items-center rounded-full border font-display", i + 1 === at ? "border-accent bg-accent text-on-accent" : "border-line-strong")}>{i + 1}</span>}
        <span className={cx(i + 1 !== at && "max-sm:sr-only")}>{s}{i + 1 < at && <span className="sr-only">, done</span>}</span>
      </li>)}
    </ol>
  );
}
export function Step({ at, profile, preferences, claude, toCheck, ready }: { at: number; profile: Profile; preferences: Preferences; claude: boolean; toCheck: number; ready: number }) {
  const router = useRouter(), { act, busy } = useAct(), [adding, setAdding] = useState(false);
  const go = (n: number) => router.push(`/welcome?step=${n}`);
  const finish = () => void act(() => rpc("profile.finish", {}), { done: "You’re set up", then: () => router.push(toCheck ? "/proof" : "/jobs") });
  if (at === 1) return <DetailsForm p={profile} short button="Save and go on" after={() => go(2)} />;
  if (at === 2) return (
    <div className="grid gap-6">
      <Importer github={profile.github_url} claude={claude} />
      <div className="flex flex-wrap items-center gap-2.5"><Button onClick={() => setAdding(true)}>Type something in instead</Button>{(toCheck > 0 || ready > 0) && <p role="status">{[toCheck && `${plural(toCheck, "thing")} found, for you to check at the end`, ready && `${ready} confirmed`].filter(Boolean).join(", ")}</p>}</div>
      <div className="flex flex-wrap gap-2.5 border-t pt-6"><Button tone="solid" onClick={() => go(3)}>{toCheck + ready ? "Go on" : "Skip this for now"}</Button><ButtonLink href="/welcome?step=1" tone="quiet">Back</ButtonLink></div>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add something you’ve done"><ClaimForm close={() => setAdding(false)} /></Sheet>
    </div>
  );
  return <div className="grid gap-5"><PreferencesForm p={preferences} short button={busy ? "Finishing" : toCheck ? "Finish, then check what we found" : "Finish and find jobs"} after={finish} /><div><ButtonLink href="/welcome?step=2" tone="quiet" className="-ml-5">Back</ButtonLink></div></div>;
}
