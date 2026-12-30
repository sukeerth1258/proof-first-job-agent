import { Bone, Loading, PaneBones } from "@/components/skeleton";
import { ListBones } from "./bones";

export default function L() { return <Loading what="jobs"><div className="mb-10 grid items-start gap-x-14 gap-y-8 lg:mb-14 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]"><div className="grid gap-5"><Bone className="h-[clamp(2.4rem,4.4vw,4.4rem)] w-11/12" /><Bone className="h-[clamp(2.4rem,4.4vw,4.4rem)] w-3/4" /><div className="mt-2 flex gap-2.5"><Bone className="h-11 w-32 rounded-full" /><Bone className="h-11 w-40 rounded-full" /></div></div><PaneBones lines={8} className="max-lg:order-last lg:mt-2" /></div><ListBones /></Loading>; }
