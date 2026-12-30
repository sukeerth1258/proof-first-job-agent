import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";

// Talks to real services. Suites that need a key skip themselves, by name, when it's missing.
const merged = mergeConfig(base, defineConfig({ test: { testTimeout: 60_000 } }));
merged.test!.include = ["tests/live/**/*.test.ts"];
export default merged;
