"use client";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { Toasts } from "./toast";

export const Providers = ({ nonce, children }: { nonce?: string; children: ReactNode }) => <MotionConfig nonce={nonce} reducedMotion="user"><Toasts>{children}</Toasts></MotionConfig>;
