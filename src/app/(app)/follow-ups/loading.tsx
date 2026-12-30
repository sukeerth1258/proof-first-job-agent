import { Bone, HeadBones, Loading } from "@/components/skeleton";

export default function L() { return <Loading what="your follow-ups"><HeadBones actions={0} /><div className="grid max-w-5xl gap-4"><Bone className="mb-2 h-7 w-20" />{[0, 1, 2].map((i) => <div key={i} className="glass fold flex flex-wrap items-center justify-between gap-5 p-5 sm:px-7"><div className="grid flex-1 basis-64 gap-2.5"><Bone className="h-7 w-2/5" /><Bone className="h-5 w-3/5" /><Bone className="h-4 w-1/3" /></div><Bone className="h-9 w-44 !rounded-full" /></div>)}</div></Loading>; }
