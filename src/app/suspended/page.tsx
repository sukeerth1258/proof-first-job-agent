import { signOut } from "@/app/(auth)/actions";
import { Plain } from "@/components/plain";
import { Button } from "@/components/ui";

export const metadata = { title: "Account suspended" };
export default function Suspended() { return <Plain title="This account is suspended."><p>Nothing can be sent or changed while it’s suspended. If you think this is a mistake, contact support.</p><form action={signOut}><Button type="submit">Sign out</Button></form></Plain>; }
