import type { Slot } from "@/lib/form-map";

export interface Brief { id: string; status: string; title: string; company: string; url: string }
export interface Match extends Brief {
  applicant: { name: string; email: string | null; phone: string | null; linkedin: string | null; github: string | null; portfolio: string | null; location: string };
  hasLetter: boolean; letterText: string | null;
  answers: { name: string; label: string; type: string; value: string | null; shown: string | null; slot: Slot }[];
}
export interface Lookup { waiting: Brief[]; match: Match | null }
export interface FieldReport { label: string; status: "filled" | "left" | "failed" }
export type EventType = "form_opened" | "form_filled" | "submit_pressed" | "confirmed" | "failed";
export type Ask =
  | { do: "lookup" }
  | { do: "file"; submissionId: string; kind: "resume" | "cover_letter" }
  | { do: "event"; submissionId: string; type: EventType; detail?: string; filled?: FieldReport[]; title?: string; company?: string }
  | { do: "pending" }
  | { do: "connect"; token: string }
  | { do: "disconnect" };
export interface Replies {
  lookup: Lookup; file: { name: string; type: string; base64: string }; event: null;
  pending: { submissionId: string; title: string; company: string } | null; connect: Lookup; disconnect: null;
}
export type Reply<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

export async function ask<K extends Ask["do"]>(m: Extract<Ask, { do: K }>): Promise<Replies[K]> {
  const r = (await chrome.runtime.sendMessage(m)) as Reply<Replies[K]> | undefined;
  if (r?.ok) return r.data;
  throw Object.assign(new Error(r?.message ?? "The extension isn't responding. Reload this page."), { code: r?.code ?? "no_reply" });
}
