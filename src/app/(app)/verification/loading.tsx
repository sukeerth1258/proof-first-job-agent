import { Bone, HeadBones, Loading, RowBones } from "@/components/skeleton";

export default function L() { return <Loading what="your checks"><HeadBones actions={0} />{[2, 3].map((n) => <div key={n} className="mb-12 grid gap-x-10 gap-y-4 lg:grid-cols-[15rem_minmax(0,1fr)]"><div className="grid content-start gap-2.5"><Bone className="h-9 w-40" /><Bone className="h-4 w-48" /></div><RowBones rows={n} chips={0} /></div>)}</Loading>; }
