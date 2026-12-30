import { HeadBones, Loading, PaperBones, RowBones } from "@/components/skeleton";

export default function L() { return <Loading what="your resumes"><HeadBones /><div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"><PaperBones className="max-h-[25rem] overflow-hidden lg:max-h-[40rem]" /><RowBones rows={4} chips={0} /></div></Loading>; }
