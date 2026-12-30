import { HeadBones, Loading, PaperBones, RowBones } from "@/components/skeleton";

export default function L() { return <Loading what="your letters"><HeadBones /><div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]"><RowBones rows={4} chips={0} /><PaperBones className="max-h-[25rem] overflow-hidden max-lg:order-first lg:max-h-[38rem]" /></div></Loading>; }
