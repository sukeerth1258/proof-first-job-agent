import { Bone, HeadBones, Loading, PaneBones } from "@/components/skeleton";

export default function L() {
  return <Loading what="today"><HeadBones /><div className="grid gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)] xl:gap-x-16"><div className="grid content-start gap-12"><Bone className="h-64 rounded-[26px_26px_26px_5px]" /><div className="grid grid-cols-6 gap-4 max-md:grid-cols-1">{Array.from({ length: 6 }, (_, i) => <div key={i} className="grid justify-items-center gap-2 max-md:flex"><Bone className="size-12 rounded-full" /><Bone className="h-4 w-16" /></div>)}</div></div><PaneBones lines={8} className="lg:mt-10" /></div></Loading>;
}
