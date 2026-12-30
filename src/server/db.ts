import "server-only";
import postgres from "postgres";
import { databaseSsl } from "@/lib/database-url";
import { env } from "./env";
import { Sql, sql } from "./sql";

export type Row = Record<string, unknown>;
export interface Tx {
  /** Rows of a statement. */
  all<T = Row>(q: Sql): Promise<T[]>;
  /** First row, or undefined. */
  one<T = Row>(q: Sql): Promise<T | undefined>;
}
export interface Driver {
  query(text: string, params: unknown[]): Promise<Row[]>;
  transaction<T>(fn: (query: Driver["query"]) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const tx = (query: Driver["query"]): Tx => ({
  async all<T>(q: Sql) {
    const { text, params } = q.compile();
    return (await query(text, params)) as T[];
  },
  async one<T>(q: Sql) {
    const { text, params } = q.compile();
    return (await query(text, params))[0] as T | undefined;
  },
});

/** Timestamps leave the database as ISO strings and big numbers as numbers, on every driver. */
export const iso = (v: string) => new Date(v.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).toISOString();
const text = (x: unknown) => String(x);
const PARSERS = {
  timestamp: { to: 1184, from: [1114, 1184], serialize: text, parse: iso },
  day: { to: 1082, from: [1082], serialize: text, parse: text },
  big: { to: 20, from: [20], serialize: text, parse: Number },
  decimal: { to: 1700, from: [1700], serialize: text, parse: Number },
};

export function postgresDriver(url: string, max: number): Driver {
  // Both are for Supabase's transaction pooler: it doesn't keep prepared statements, and it loses
  // queries sent down a connection that is still waiting for an earlier answer.
  const client = postgres(url, { ...databaseSsl(url), max, prepare: false, max_pipeline: 1, onnotice: () => {}, types: PARSERS, connection: { application_name: "proof-first" } });
  const run = (c: Pick<postgres.Sql, "unsafe">): Driver["query"] => async (text, params) =>
    (await c.unsafe(text, params as postgres.ParameterOrJSON<never>[])) as unknown as Row[];
  return {
    query: run(client),
    async transaction<T>(fn: (query: Driver["query"]) => Promise<T>) {
      let out!: T;
      await client.begin(async (c) => { out = await fn(run(c)); });
      return out;
    },
    close: () => client.end({ timeout: 5 }),
  };
}

const store = globalThis as unknown as { __pfDriver?: Driver };
export function driver(): Driver {
  return (store.__pfDriver ??= postgresDriver(env().DATABASE_URL, env().DATABASE_POOL_MAX));
}
export function setDriver(d: Driver) {
  store.__pfDriver = d;
}

/**
 * Trusted access. Bypasses Row Level Security, so every statement that touches
 * user data must carry its own user_id predicate.
 */
export const db: Tx = {
  all: (q) => tx(driver().query).all(q),
  one: (q) => tx(driver().query).one(q),
};
export const transaction = <T>(fn: (t: Tx) => Promise<T>) => driver().transaction((q) => fn(tx(q)));

/** Run as one user, with Row Level Security applied by the database. */
export function asUser<T>(userId: string, fn: (t: Tx) => Promise<T>): Promise<T> {
  return driver().transaction(async (query) => {
    const t = tx(query);
    await t.all(sql`select set_config('app.user_id', ${userId}, true)`);
    await t.all(sql`set local role app_user`);
    return fn(t);
  });
}
