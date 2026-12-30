import { HeadBones, Loading, RowBones } from "@/components/skeleton";

export default function L() { return <Loading what="administration"><HeadBones actions={0} /><RowBones pick={false} rows={7} chips={1} /></Loading>; }
