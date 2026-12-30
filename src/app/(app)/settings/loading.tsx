import { Bone, HeadBones, Loading } from "@/components/skeleton";

export default function L() { return <Loading what="your settings"><HeadBones actions={0} /><div className="glass fold divide-y px-5 sm:px-8">{Array.from({ length: 6 }, (_, i) => <div key={i} className="grid gap-x-12 gap-y-4 py-8 lg:grid-cols-[16rem_minmax(0,1fr)]"><Bone className="h-7 w-40" /><div className="grid gap-3"><Bone className="h-4 w-4/5 max-w-lg" /><Bone className="h-4 w-3/5 max-w-md" /><Bone className="h-10 w-40 rounded-full" /></div></div>)}</div></Loading>; }
