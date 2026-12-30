import { Bone, HeadBones, Loading, PaneBones, RowBones } from "@/components/skeleton";

export default function L() { return <Loading what="your emails"><HeadBones /><div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]"><div><Bone className="mb-5 h-7 w-28" /><RowBones rows={4} chips={1} /></div><PaneBones lines={3} className="max-lg:order-first lg:-mt-16" /></div></Loading>; }
