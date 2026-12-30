import { Bone, HeadBones, Loading, PaneBones } from "@/components/skeleton";

export default function L() { return <Loading what="your interviews"><HeadBones /><div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-12"><Bone className="h-72 rounded-[26px_26px_26px_5px] lg:col-span-7" /><PaneBones lines={5} className="lg:col-span-5" /></div></Loading>; }
