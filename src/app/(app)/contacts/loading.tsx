import { Bone, HeadBones, Loading, RowBones } from "@/components/skeleton";

export default function L() { return <Loading what="your contacts"><HeadBones /><div className="mb-10 flex flex-wrap gap-6"><Bone className="h-11 w-full max-w-md rounded-full" /><Bone className="h-11 w-72 rounded-full" /></div>{[2, 1].map((n) => <div key={n} className="mb-12 grid gap-x-10 gap-y-3 xl:grid-cols-[14rem_minmax(0,1fr)]"><div className="grid content-start gap-2.5"><Bone className="h-9 w-40" /><Bone className="h-4 w-28" /></div><RowBones rows={n} /></div>)}</Loading>; }
