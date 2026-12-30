import { HeadBones, Loading, PaneBones } from "@/components/skeleton";

export default function L() { return <Loading what="your profile"><HeadBones actions={0} /><div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"><PaneBones lines={14} /><div className="grid gap-10 lg:mt-28"><PaneBones lines={10} /><PaneBones lines={3} /></div></div></Loading>; }
