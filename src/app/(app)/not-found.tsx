import { ButtonLink, Masthead } from "@/components/ui";

export const metadata = { title: "Not found" };
export default function NotFound() { return <><Masthead title="That isn’t here.">It may have been deleted, or it belongs to a different account.</Masthead><ButtonLink href="/dashboard" tone="solid">Go to today</ButtonLink></>; }
