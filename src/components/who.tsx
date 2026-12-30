import type { ContactEmail } from "@/server/services/contacts";
import { EMAIL } from "./status";

/** One person, in brief: who they are, why them, and whether we can reach them. */
export function Person({ name, title, why, email }: { name: string; title: string | null; why: string | null; email: ContactEmail | null }) {
  return <div className="grid gap-1.5"><p><span className="font-semibold">{name}</span>{title && <span className="text-soft">, {title}</span>}</p>{why && <p className="small text-soft">{why}</p>}{email ? <p className="flex flex-wrap items-center gap-2"><span className="[overflow-wrap:anywhere]">{email.email}</span><EMAIL.Chip of={email.status} /></p> : <p className="small text-soft">We don’t have an address for them.</p>}</div>;
}
