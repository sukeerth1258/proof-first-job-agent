import { Plain } from "@/components/plain";
import { Note } from "@/components/ui";

export const metadata = { title: "Privacy" };
export default function Privacy() {
  return (
    <Plain title="What we keep, and why">
      <Note tone="gold">This describes how the software handles data. Whoever runs this site must add their legal name, contact details and any notices their law requires before opening it to the public.</Note>
      <h2>What we keep about you</h2>
      <ul><li>Your account: name, email address, and a password that’s stored only in scrambled form.</li><li>What you tell us: your profile, preferences, work history, evidence and uploaded files.</li><li>What you make and send: resumes, letters, applications and emails, exactly as you approved them.</li><li>Records of payments and credits. Card details go straight to Razorpay and never reach us.</li></ul>
      <h2>Your Gmail</h2>
      <p>If you connect Gmail, we ask for one permission: to send email as you. We can’t read your inbox, and drafts stay here until you send them. The connection is encrypted, and you can remove it at any time in Settings.</p>
      <h2>Who else handles it</h2>
      <ul><li>Supabase stores the database, sign-ins and files.</li><li>Anthropic’s Claude writes drafts when you ask for them. It gets the job advert and the parts of your profile the draft needs.</li><li>Hunter, Apollo and Snov.io look up work email addresses, if the site’s owner has connected them. They get the name and company of the person you look up.</li><li>Employers get what you approve.</li></ul>
      <h2>People you write to</h2>
      <p>We keep a contact’s name, job title, work email address and where we found them, so you can judge whether to write. Every email has a link that stops all further mail from this site. If a data provider says someone has opted out, we don’t look them up.</p>
      <h2>Leaving</h2>
      <p>You can download everything, or delete your account and everything in it, from Settings. We keep a short record that an account was deleted, without your details.</p>
    </Plain>
  );
}
