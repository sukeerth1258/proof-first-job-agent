import "server-only";
import { AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, LevelFormat, Packer, Paragraph, TabStopType, TextRun } from "docx";
import { LINK, type LetterContent, type ResumeContent, type Template } from "@/lib/documents";

const FONT = "Calibri";
const doc = (size: number, margin: number, children: Paragraph[], title: string) => new Document({
  title, styles: { default: { document: { run: { font: FONT, size, color: "211A1C" } } } },
  numbering: { config: [{ reference: "dot", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 280, hanging: 200 } } } }] }] },
  sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: margin, bottom: margin, left: margin, right: margin } } }, children }],
});
export async function resumeDocx(r: ResumeContent, template: Template): Promise<Buffer> {
  const compact = template === "compact", size = compact ? 19 : 21, margin = compact ? 720 : 960, ink = template === "modern" ? "651B32" : "211A1C";
  const align = template === "classic" ? AlignmentType.CENTER : AlignmentType.LEFT, right = 11906 - margin * 2;
  const h = (t: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, spacing: { before: compact ? 140 : 220, after: 60 }, border: template === "modern" ? undefined : { bottom: { style: BorderStyle.SINGLE, size: 4, color: "8A7D80", space: 1 } }, children: [new TextRun({ text: t, bold: true, size: size + 4, color: ink, font: FONT })] });
  const link = (u: string) => new ExternalHyperlink({ link: u, children: [new TextRun({ text: LINK(u) })] });
  const contact = [r.header.email, r.header.phone, r.header.location].filter(Boolean).join("  |  ");
  const out: Paragraph[] = [new Paragraph({ heading: HeadingLevel.TITLE, alignment: align, children: [new TextRun({ text: r.header.name, bold: true, size: size * 2, color: ink, font: FONT })] })];
  if (r.header.headline) out.push(new Paragraph({ alignment: align, children: [new TextRun({ text: r.header.headline, bold: true })] }));
  if (contact) out.push(new Paragraph({ alignment: align, children: [new TextRun(contact)] }));
  if (r.header.links.length) out.push(new Paragraph({ alignment: align, children: r.header.links.flatMap((l, i) => (i ? [new TextRun("  |  "), link(l)] : [link(l)])) }));
  if (r.summary.text) out.push(h("Summary"), new Paragraph(r.summary.text));
  if (r.skills.length) out.push(h("Skills"), new Paragraph(r.skills.map((s) => s.name).join(", ")));
  for (const s of r.sections) {
    if (!s.items.length) continue;
    out.push(h(s.title));
    for (const i of s.items) {
      out.push(new Paragraph({ keepNext: true, spacing: { before: 80 }, tabStops: [{ type: TabStopType.RIGHT, position: right }], children: [new TextRun({ text: i.heading, bold: true }), ...(i.meta ? [new TextRun({ text: `\t${i.meta}` })] : [])] }));
      if (i.subheading) out.push(new Paragraph({ keepNext: i.bullets.length > 0, children: [new TextRun(i.subheading)] }));
      if (i.url) out.push(new Paragraph({ children: [link(i.url)] }));
      for (const b of i.bullets) out.push(new Paragraph({ numbering: { reference: "dot", level: 0 }, children: [new TextRun(b.text)] }));
    }
  }
  return Packer.toBuffer(doc(size, margin, out, `${r.header.name}, resume`));
}
export const letterDocx = (name: string, contact: string, p: LetterContent) => Packer.toBuffer(doc(22, 1200, [
  new Paragraph({ children: [new TextRun({ text: name, bold: true, size: 34 })] }), new Paragraph({ spacing: { after: 400 }, children: [new TextRun(contact)] }),
  ...p.map((x) => new Paragraph({ spacing: { after: 200 }, children: x.text.split("\n").map((l, i) => new TextRun({ text: l, break: i ? 1 : 0 })) })),
], `${name}, cover letter`));
