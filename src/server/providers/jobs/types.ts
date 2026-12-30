import type { JobDraft, JobQuestion } from "@/lib/jobs";

export interface JobQuery {
  text: string;
  country?: string;
  city?: string;
  remote?: boolean;
  maxDaysOld?: number;
  salaryMin?: number;
  employment?: string;
}
/** An employer's own board: list everything, then check one vacancy by id. */
export interface BoardSource {
  id: "greenhouse" | "lever" | "ashby";
  list(board: string, companyName: string): Promise<JobDraft[]>;
  check(board: string, externalId: string): Promise<{ open: boolean; questions?: JobQuestion[]; description?: string }>;
}
/** A search service. `partial` means it told us there was more than it returned. */
export interface SearchSource {
  id: "remotive" | "arbeitnow" | "adzuna" | "jsearch";
  search(q: JobQuery): Promise<{ jobs: JobDraft[]; partial?: string }>;
}
