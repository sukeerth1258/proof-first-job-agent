import { Plain } from "@/components/plain";
import { Note } from "@/components/ui";

export const metadata = { title: "Terms" };
export default function Terms() {
  return (
    <Plain title="Fair use, in plain words">
      <Note tone="gold">These are working terms for the software. Whoever runs this site should have a lawyer review them, and add their legal name and governing law, before opening it to the public.</Note>
      <h2>What you agree to</h2>
      <ul><li>Say only what’s true about yourself. You’re responsible for what you confirm and approve.</li><li>Write to people about real opportunities, one at a time. No bulk mail.</li><li>Respect anyone who asks you to stop.</li><li>Follow the rules of the employers’ sites you apply through.</li></ul>
      <h2>What we do and don’t promise</h2>
      <ul><li>We check vacancies, companies and email addresses as well as we can, and show you how sure we are. We can’t promise that a job is genuine or that anyone will reply.</li><li>We never apply or write on your behalf without your approval.</li><li>If a job turns out to be closed or fake before you’ve sent anything, the credit comes back to you.</li></ul>
      <h2>Paying</h2>
      <p>Paid plans renew each month until you cancel. When you cancel, the plan runs to the end of the month you’ve paid for.</p>
      <h2>Stopping</h2>
      <p>You can delete your account at any time. We may suspend accounts that send spam, make false claims or put other people at risk.</p>
    </Plain>
  );
}
