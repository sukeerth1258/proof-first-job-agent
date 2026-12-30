import { Bone, Loading, PaneBones, PaperBones } from "@/components/skeleton";

export default function L() { return <Loading what="the letter"><div className="grid items-start gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]"><div className="grid gap-7"><div className="grid gap-3"><Bone className="h-5 w-24" /><Bone className="h-10 w-3/5" /><Bone className="h-4 w-2/5" /></div><PaperBones className="min-h-[52rem] !p-14" /></div><div className="grid gap-7"><PaneBones lines={3} /><PaneBones lines={5} /></div></div></Loading>; }
