/**
 * A small tagged-template SQL builder. Every interpolated value becomes a bound
 * parameter; the only way to put text into the statement is another `sql`
 * fragment or `ident`, which accepts plain identifiers only.
 */
export class Sql {
  constructor(readonly strings: readonly string[], readonly values: readonly unknown[]) {}
  compile(): { text: string; params: unknown[] } {
    const params: unknown[] = [];
    const walk = (q: Sql): string =>
      q.strings.reduce((out, part, i) => {
        if (i === 0) return part;
        const v = q.values[i - 1];
        if (v instanceof Sql) return out + walk(v) + part;
        params.push(v === undefined ? null : v instanceof Date ? v.toISOString() : v);
        return `${out}$${params.length}${part}`;
      }, "");
    return { text: walk(this), params };
  }
}

export const sql = (strings: TemplateStringsArray, ...values: unknown[]) => new Sql(strings, values);
export const empty = new Sql([""], []);

export function join(parts: Sql[], separator: "," | " and " | " or " = ","): Sql {
  if (parts.length === 0) return empty;
  return new Sql(["", ...parts.slice(1).map(() => separator), ""], parts);
}

export function ident(name: string): Sql {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Not an identifier: ${name}`);
  return new Sql([`"${name}"`], []);
}

/** Bind as jsonb. Goes through text so every driver encodes it the same way. */
export const json = (value: unknown) => sql`(${JSON.stringify(value ?? null)}::text)::jsonb`;

/** Bind an array without relying on driver-specific array encoding. */
export function array(values: readonly (string | number)[], type: "text" | "uuid" | "int" = "text"): Sql {
  const t = new Sql([type], []);
  return sql`(array(select jsonb_array_elements_text((${JSON.stringify(values)}::text)::jsonb)))::${t}[]`;
}

/** `a = $1, b = $2` from an object of column values. */
export function assignments(values: Record<string, unknown>): Sql {
  return join(Object.entries(values).map(([k, v]) => sql`${ident(k)} = ${v}`));
}
