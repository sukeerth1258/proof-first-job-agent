import { Heading, Masthead, Pane } from "@/components/ui";
import { requireViewer } from "@/server/auth";
import { getProfile } from "@/server/services/profile";
import { DetailsForm, PreferencesForm } from "./forms";
import { Github } from "./github";

export const metadata = { title: "Profile and preferences" };
export default async function ProfilePage() {
  const v = await requireViewer(), { profile, preferences } = await getProfile(v.userId);
  return (
    <>
      <Masthead title="You, and what you’re looking for.">Your details go on resumes and forms. Your preferences decide what counts as a good match.</Masthead>
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Pane level="glass-strong"><Heading>Your details</Heading><DetailsForm p={profile} /></Pane>
        <div className="grid gap-10 lg:mt-28"><Pane id="looking"><Heading>What you’re looking for</Heading><PreferencesForm p={preferences} /></Pane><Pane><Github url={profile.github_url} verifiedAt={profile.github_verified_at} /></Pane></div>
      </div>
    </>
  );
}
