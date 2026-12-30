"use client";
import { useState } from "react";
import { SheetButton } from "@/components/dialog";
import { Hold } from "@/components/hold";
import { useAct, useToast } from "@/components/toast";
import { Button, Field, Input } from "@/components/ui";
import { rpc } from "@/lib/rpc";

interface Paid { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string }
type Checkout = new (o: { key: string; subscription_id: string; name: string; description: string; prefill: { email: string }; theme: { color: string }; handler: (r: Paid) => void; modal: { ondismiss: () => void } }) => { open: () => void };
let loading: Promise<Checkout> | undefined;
const razorpay = () => (loading ??= new Promise<Checkout>((ok, no) => {
  const s = document.createElement("script");
  s.src = "https://checkout.razorpay.com/v1/checkout.js";
  s.onload = () => ok((window as unknown as { Razorpay: Checkout }).Razorpay);
  s.onerror = () => { loading = undefined; s.remove(); no(new Error("blocked")); };
  document.head.append(s);
}));

/** Razorpay takes the payment in its own window. The plan starts only once the server has checked it with Razorpay. */
export function Subscribe({ planId, name, email, ready }: { planId: string; name: string; email: string; ready: boolean }) {
  const { act, busy } = useAct(), { put } = useToast(), [open, setOpen] = useState(false);
  const start = async () => {
    const Window = await razorpay().catch(() => null);
    if (!Window) return void put({ state: "failed", title: "Razorpay’s payment window didn’t load", detail: "A content blocker may be stopping it. You haven’t been charged." });
    const c = await act(() => rpc("billing.checkout", { planId }), { working: "Opening Razorpay", stay: true });
    if (!c) return;
    setOpen(true);
    new Window({
      key: c.keyId, subscription_id: c.subscriptionId, name: "Proof First", description: c.planName, prefill: { email }, theme: { color: "#651b32" }, modal: { ondismiss: () => { setOpen(false); put({ state: "partial", title: "Payment window closed", detail: "You haven’t been charged." }); } },
      handler: (r) => { setOpen(false); void act(() => rpc("billing.confirm", { paymentId: r.razorpay_payment_id, subscriptionId: r.razorpay_subscription_id, signature: r.razorpay_signature }), { working: "Checking the payment with Razorpay", done: ({ status }) => (status === "active" ? `You’re on ${name}` : { state: "partial", title: "Payment received", detail: "Razorpay is still setting up your plan. It will show here shortly." }) }); },
    }).open();
  };
  return <Button tone="solid" busy={busy || open} disabled={!ready} onClick={() => void start()}>Move to {name}</Button>;
}
export function CancelPlan({ until }: { until: string }) {
  const { act } = useAct();
  return <SheetButton label="Cancel plan" tone="quiet" size="sm" title="Cancel your plan?" lead={<>You keep everything you’ve paid for until {until}. After that you’re on the free plan, and nothing you’ve made is lost.</>}>{(close) => <Hold alarm label="Hold to cancel" ask="Stop your plan renewing?" yes="Cancel it" done="Cancelled" onConfirm={() => act(() => rpc("billing.cancel", {}).then(() => true), { working: "Telling Razorpay", done: "Your plan won’t renew", then: close })} />}</SheetButton>;
}
export function Budget({ dollars }: { dollars: number }) {
  const { act, busy } = useAct(), [v, setV] = useState(String(dollars)), n = Number(v), bad = v.trim() === "" || !(n >= 0 && n <= 1000);
  return <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (!bad) void act(() => rpc("billing.budget", { dollars: n }), { done: "Limit saved" }); }}><Field id="cap" label="Stop at (US dollars a month)" error={bad ? "Enter an amount from 0 to 1,000." : null}><div className="flex gap-2"><Input id="cap" inputMode="decimal" value={v} aria-invalid={bad} aria-describedby={bad ? "cap-error" : undefined} onChange={(e) => setV(e.target.value)} className="max-w-32" /><Button type="submit" busy={busy} disabled={bad || n === dollars}>Save</Button></div></Field></form>;
}
