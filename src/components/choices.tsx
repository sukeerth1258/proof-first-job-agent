/** Several of a few. Real checkboxes, drawn as pills. */
export function Choices({ legend, options, names, value, onChange }: { legend: string; options: readonly string[]; names: Record<string, string>; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">{options.map((o) => (
        <label key={o} className="cursor-pointer rounded-full border border-line-strong px-4 py-2 transition-colors select-none hover:border-current has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ring)">
          <input type="checkbox" className="sr-only" checked={value.includes(o)} onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((x) => x !== o))} />{names[o] ?? o}
        </label>
      ))}</div>
    </fieldset>
  );
}
