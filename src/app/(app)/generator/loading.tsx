import { Bone, HeadBones, Loading, PaneBones, RowBones } from "@/components/skeleton";

export default function L() { return <Loading what="your application packs"><HeadBones /><div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,21rem)]"><div><Bone className="mb-5 h-7 w-52" /><RowBones rows={5} chips={1} /></div><PaneBones lines={4} title={false} className="max-lg:hidden lg:-mt-16" /></div></Loading>; }
