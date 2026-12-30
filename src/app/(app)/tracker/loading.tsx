import { Bone, HeadBones, Loading, RowBones } from "@/components/skeleton";

export default function L() {
  return (
    <Loading what="your applications"><HeadBones actions={0} />
      <div className="glass fold mb-8 grid gap-1 px-4 py-5 sm:px-6 md:grid-cols-7">{Array.from({ length: 7 }, (_, i) => <div key={i} className="flex items-center gap-4 md:flex-col md:gap-1.5"><span className="grid size-12 place-items-center md:size-[3.9rem]"><Bone className="size-8 rounded-full" /></span><Bone className="h-4 w-20" /></div>)}</div>
      <Bone className="mb-10 h-11 w-full max-w-md rounded-full" />
      <div className="grid gap-12">{[3, 4].map((n) => <div key={n} className="grid gap-x-10 gap-y-3 xl:grid-cols-[14rem_minmax(0,1fr)]"><div className="grid content-start gap-2"><Bone className="h-10 w-40" /><Bone className="h-4 w-24" /></div><RowBones rows={n} chips={1} /></div>)}</div>
    </Loading>
  );
}
