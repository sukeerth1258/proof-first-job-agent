import { PaneBones } from "@/components/skeleton";
import { JobBones } from "../bones";

export default function L() { return <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,25rem)]"><JobBones /><div className="grid gap-7 lg:mt-10"><PaneBones lines={8} /><PaneBones lines={5} /></div></div>; }
