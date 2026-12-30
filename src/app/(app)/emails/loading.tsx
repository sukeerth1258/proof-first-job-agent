import { Bone, HeadBones, Loading, RowBones } from "@/components/skeleton";

export default function L() { return <Loading what="addresses"><HeadBones /><Bone className="mb-6 h-10 w-full max-w-lg rounded-full" /><RowBones rows={5} /></Loading>; }
