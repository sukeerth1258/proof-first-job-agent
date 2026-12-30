import { Bone, HeadBones, Loading, PaneBones } from "@/components/skeleton";

export default function L() { return <Loading what="the interview"><HeadBones actions={0} /><div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-12"><Bone className="h-[30rem] rounded-[26px_26px_26px_5px] lg:col-span-8" /><PaneBones lines={8} className="lg:col-span-4" /></div></Loading>; }
