import "server-only";
import path from "node:path";
import { Document, Font, Link, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { LINK, RESUME_LOOK, type LetterContent, type ResumeContent, type Template } from "@/lib/documents";

// TrueType on purpose: the PDF writer can't read woff2.
const DIR = path.join(process.cwd(), "node_modules/@expo-google-fonts/source-sans-3");
Font.register({ family: "Source", fonts: ([[400, "400Regular"], [600, "600SemiBold"], [700, "700Bold"]] as const).map(([fontWeight, n]) => ({ fontWeight, src: path.join(DIR, n, `SourceSans3_${n}.ttf`) })) });
Font.registerHyphenationCallback((w) => [w]);

/** One column, real text, standard headings, no tables or images: what applicant tracking systems read reliably. */
export function ResumePdf({ content: r, template }: { content: ResumeContent; template: Template }) {
  const t = RESUME_LOOK[template];
  const s = StyleSheet.create({
    page: { fontFamily: "Source", fontSize: t.size, lineHeight: 1.38, color: "#211A1C", paddingHorizontal: t.pad, paddingVertical: t.pad - 6 },
    name: { fontSize: t.size * 2.1, fontWeight: 700, color: t.ink, lineHeight: 1.15, textAlign: t.center ? "center" : "left" }, line: { textAlign: t.center ? "center" : "left", marginTop: 2 },
    h2: { fontSize: t.size * 1.18, fontWeight: 700, color: t.ink, marginTop: t.gap, marginBottom: 4, paddingBottom: t.rule ? 2 : 0, borderBottomWidth: t.rule ? 0.7 : 0, borderBottomColor: "#8a7d80" },
    row: { flexDirection: "row", justifyContent: "space-between", gap: 12 }, bold: { fontWeight: 600 }, item: { marginBottom: t.gap * 0.55 }, bullet: { flexDirection: "row", marginTop: 1.5 }, link: { color: "#211A1C", textDecoration: "none" },
  });
  const contact = [r.header.email, r.header.phone, r.header.location].filter(Boolean).join("  |  ");
  return (
    <Document title={`${r.header.name}, resume`} author={r.header.name}>
      <Page size="A4" style={s.page}>
        <Text style={s.name}>{r.header.name}</Text>
        {r.header.headline ? <Text style={[s.line, s.bold]}>{r.header.headline}</Text> : null}
        {contact ? <Text style={s.line}>{contact}</Text> : null}
        {r.header.links.length ? <Text style={s.line}>{r.header.links.map((l, i) => <Text key={l}>{i ? "  |  " : ""}<Link src={l} style={s.link}>{LINK(l)}</Link></Text>)}</Text> : null}
        {r.summary.text ? <View><Text style={s.h2} minPresenceAhead={30}>Summary</Text><Text>{r.summary.text}</Text></View> : null}
        {r.skills.length ? <View><Text style={s.h2} minPresenceAhead={30}>Skills</Text><Text>{r.skills.map((x) => x.name).join(", ")}</Text></View> : null}
        {r.sections.filter((x) => x.items.length).map((sec) => (
          <View key={sec.id}>
            <Text style={s.h2} minPresenceAhead={40}>{sec.title}</Text>
            {sec.items.map((i) => (
              <View key={i.id} style={s.item}>
                <View style={s.row} wrap={false}><Text style={[s.bold, { flex: 1 }]}>{i.heading}</Text>{i.meta ? <Text>{i.meta}</Text> : null}</View>
                {i.subheading ? <Text>{i.subheading}</Text> : null}
                {i.url ? <Link src={i.url} style={s.link}>{LINK(i.url)}</Link> : null}
                {i.bullets.map((b, k) => <View key={k} style={s.bullet} wrap={false}><Text style={{ width: 11 }}>•</Text><Text style={{ flex: 1 }}>{b.text}</Text></View>)}
              </View>
            ))}
          </View>
        ))}
      </Page>
    </Document>
  );
}
function LetterPdf({ name, contact, paragraphs }: { name: string; contact: string; paragraphs: LetterContent }) {
  return (
    <Document title={`${name}, cover letter`} author={name}>
      <Page size="A4" style={{ fontFamily: "Source", fontSize: 11, lineHeight: 1.5, color: "#211A1C", padding: 60 }}>
        <Text style={{ fontSize: 18, fontWeight: 700 }}>{name}</Text>
        <Text style={{ marginBottom: 28 }}>{contact}</Text>
        {paragraphs.map((p, i) => <Text key={i} style={{ marginBottom: 11 }}>{p.text}</Text>)}
      </Page>
    </Document>
  );
}
export const resumePdf = (content: ResumeContent, template: Template) => renderToBuffer(<ResumePdf content={content} template={template} />);
export const letterPdf = (name: string, contact: string, paragraphs: LetterContent) => renderToBuffer(<LetterPdf name={name} contact={contact} paragraphs={paragraphs} />);
