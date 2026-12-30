import { HeadBones, Loading, PaneBones } from "@/components/skeleton";

export default function L() { return <Loading what="administration"><HeadBones actions={0} /><div className="grid gap-8 lg:grid-cols-12"><PaneBones lines={9} className="lg:col-span-7" /><PaneBones lines={6} className="lg:col-span-5" /></div></Loading>; }
