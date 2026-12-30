import { Backdrop } from "@/components/backdrop";
import { ButtonLink } from "@/components/ui";

export default function NotFound() {
  return <main className="relative isolate grid min-h-dvh content-center gap-5 px-6 sm:px-12 lg:px-20"><Backdrop fixed="home" /><h1 className="display-1 max-w-[14ch]">There’s nothing at this address.</h1><p className="max-w-[48ch] text-soft">It may have been deleted, or the link may be wrong.</p><div><ButtonLink href="/dashboard" tone="solid">Go to your dashboard</ButtonLink></div></main>;
}
