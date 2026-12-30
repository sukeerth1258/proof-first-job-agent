import { ButtonLink, Empty, Masthead } from "@/components/ui";
import { requireViewer } from "@/server/auth";
import { env } from "@/server/env";
import { usableClaims } from "@/server/services/profile";
import { getPortfolio } from "@/server/services/studio";
import { PortfolioEditor, StartPortfolio } from "./editor";

export const metadata = { title: "Portfolio" };
export default async function Portfolio() {
  const v = await requireViewer(), [row, claims] = await Promise.all([getPortfolio(v.userId), usableClaims(v.userId)]);
  return (
    <>
      <Masthead title={row ? "Type straight onto your page." : "A page to send people to."}>{row ? "What you see here is what they’ll see. Click any text to change it." : "Your projects, your work and how to reach you, at an address you can put in a letter or an email."}</Masthead>
      {row ? <PortfolioEditor key={row.id} row={row} claims={claims} origin={new URL(env().APP_URL).origin} />
        : claims.length ? <Empty title="You haven’t made one yet." action={<StartPortfolio />}>{`We’ll start it from the ${claims.length} things you’ve confirmed. Nobody else sees it until you publish it.`}</Empty>
          : <Empty title="Start with your proof vault." action={<ButtonLink href="/proof" tone="solid">Add what you’ve done</ButtonLink>}>Your page is made from work you’ve confirmed, so add some of that first.</Empty>}
    </>
  );
}
