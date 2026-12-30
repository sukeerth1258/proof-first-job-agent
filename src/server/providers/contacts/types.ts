export type EmailStatus = "valid" | "accept_all" | "unknown" | "invalid" | "unverified";
export interface FoundEmail { email: string; confidence: number | null; status: EmailStatus; sourceUrl: string | null }
export interface FoundPerson { name: string; title: string | null; department: string | null; profileUrl: string | null; email: FoundEmail | null; /** true when the provider saw the address published, not generated it */ published: boolean }
export interface VerifyResult { status: Exclude<EmailStatus, "unverified">; score: number | null; detail: Record<string, unknown> }
/** A slow check that hasn't finished. Nothing is recorded; the person can try again shortly. */
export interface Pending { pending: true }
