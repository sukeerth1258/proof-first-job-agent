import { Bone, HeadBones, Loading, PaneBones } from "@/components/skeleton";

export default function L() { return <Loading what="your portfolio"><HeadBones actions={0} /><div className="grid items-start gap-x-10 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,22rem)]"><div className="grid gap-5"><div className="flex gap-2">{[0, 1, 2].map((i) => <Bone key={i} className="h-10 w-24 rounded-full" />)}</div><Bone className="h-[46rem] rounded-[22px_22px_22px_5px]" /></div><div className="grid gap-7"><PaneBones lines={3} /><PaneBones lines={2} /><PaneBones lines={5} /></div></div></Loading>; }
