import { Bone, Loading, PaneBones, PaperBones } from "@/components/skeleton";

export default function L() { return <Loading what="the email"><Bone className="h-5 w-20" /><Bone className="mt-3 h-11 w-[min(26rem,80%)]" /><Bone className="mt-3 mb-8 h-6 w-48" /><div className="grid items-start gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,23rem)]"><PaperBones className="h-[30rem] overflow-hidden" /><div className="grid gap-6"><PaneBones lines={5} /><PaneBones lines={3} /></div></div></Loading>; }
