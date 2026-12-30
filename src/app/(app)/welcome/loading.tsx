import { Bone, Loading, PaneBones } from "@/components/skeleton";

export default function L() { return <Loading><div className="grid items-start gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"><div className="grid gap-6"><div className="flex gap-6 lg:grid lg:gap-4">{[0, 1, 2].map((i) => <Bone key={i} className="h-[30px] w-[30px] rounded-full sm:w-44" />)}</div><Bone className="h-12 w-4/5" /><Bone className="h-5 w-3/5" /></div><PaneBones lines={12} title={false} /></div></Loading>; }
