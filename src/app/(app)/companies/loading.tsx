import { Bone, HeadBones, Loading, RowBones } from "@/components/skeleton";

export default function L() { return <Loading what="companies"><HeadBones actions={2} /><Bone className="mb-8 h-11 w-full max-w-md rounded-full" /><Bone className="mb-4 h-7 w-56" /><RowBones rows={6} chips={1} /></Loading>; }
