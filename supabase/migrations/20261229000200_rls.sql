-- Role the server assumes when acting for a signed-in user.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user nologin nobypassrls;
  end if;
end $$;
do $$ begin execute format('grant app_user to %I', current_user); end $$;

grant usage on schema public to app_user;

-- Nothing is reachable through PostgREST, and nothing is executable by default.
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

grant execute on function public.current_user_id() to app_user;
grant execute on function public.touch_updated_at() to app_user;
grant execute on function public.guard_submitted_status() to app_user;
grant execute on function public.guard_submitted_insert() to app_user;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  -- Rows the user owns and may edit through the app.
  foreach t in array array['documents','claims','evidence','saved_jobs','contacts','contact_sources',
    'resumes','resume_versions','cover_letters','portfolios','applications','application_answers',
    'follow_ups','interviews','interview_answers','email_drafts']
  loop
    execute format('grant select, insert, update, delete on public.%I to app_user', t);
    execute format('create policy own_rows on public.%I to app_user using (user_id = public.current_user_id()) with check (user_id = public.current_user_id())', t);
  end loop;

  -- Rows the user may read but only trusted server code may write.
  foreach t in array array['oauth_connections','extension_tokens','job_matches','contact_emails',
    'email_verifications','do_not_contact','application_events','approvals','application_submissions',
    'sent_emails','subscriptions','payments','budgets','credit_log','provider_usage','notifications']
  loop
    execute format('grant select on public.%I to app_user', t);
    execute format('create policy own_rows_read on public.%I for select to app_user using (user_id = public.current_user_id())', t);
  end loop;

  -- Reference data every signed-in user can read.
  foreach t in array array['sources','source_boards','companies','company_leadership','jobs','job_sources','job_checks','plans']
  loop
    execute format('grant select on public.%I to app_user', t);
    execute format('create policy readable on public.%I for select to app_user using (public.current_user_id() is not null)', t);
  end loop;
end $$;

grant select on public.users to app_user;
create policy own_user on public.users for select to app_user using (id = public.current_user_id());

grant select on public.profiles, public.preferences to app_user;
grant update (full_name, contact_email, phone, country, city, headline, summary, linkedin_url, github_url,
  portfolio_url, notice_period_days, available_from, work_authorization, theme, onboarding_completed_at)
  on public.profiles to app_user;
grant update (roles, industries, companies, countries, cities, workplace_types, employment_types,
  experience_level, years_experience, salary_min, salary_currency, needs_visa_sponsorship,
  startup_friendly, daily_email_limit) on public.preferences to app_user;
create policy own_profile on public.profiles to app_user
  using (user_id = public.current_user_id()) with check (user_id = public.current_user_id());
create policy own_preferences on public.preferences to app_user
  using (user_id = public.current_user_id()) with check (user_id = public.current_user_id());

grant update (read_at) on public.notifications to app_user;
create policy own_notifications_read on public.notifications for update to app_user
  using (user_id = public.current_user_id()) with check (user_id = public.current_user_id());

-- Only the server can mark a claim or its evidence as checked.
create or replace function public.guard_claim_verified() returns trigger
language plpgsql as $$
begin
  if current_user = 'app_user' and new.status = 'verified'
     and (tg_op = 'INSERT' or old.status is distinct from 'verified'
          or new.title is distinct from old.title or new.description is distinct from old.description
          or new.data is distinct from old.data) then
    raise exception 'claims are verified by evidence checks, not by hand' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger claims_guard_verified before insert or update on public.claims
  for each row execute function public.guard_claim_verified();
create or replace function public.guard_evidence_check() returns trigger
language plpgsql as $$
begin
  if current_user = 'app_user' and new.check_status <> 'unchecked'
     and (tg_op = 'INSERT' or new.check_status is distinct from old.check_status
          or new.url is distinct from old.url) then
    raise exception 'evidence checks are recorded by the server' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger evidence_guard_check before insert or update on public.evidence
  for each row execute function public.guard_evidence_check();

-- A row may only point at other rows of the same user.
create or replace function public.guard_same_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
declare i int := 0; v_id uuid; v_ok boolean;
begin
  while i < tg_nargs loop
    execute format('select ($1).%I::uuid', tg_argv[i]) into v_id using new;
    if v_id is not null then
      execute format('select exists (select 1 from public.%I where id = $1 and user_id = $2)', tg_argv[i + 1])
        into v_ok using v_id, new.user_id;
      if not v_ok then
        raise exception '% does not belong to this user', tg_argv[i] using errcode = 'foreign_key_violation';
      end if;
    end if;
    i := i + 2;
  end loop;
  return new;
end $$;
create trigger same_owner before insert or update on public.evidence for each row
  execute function public.guard_same_owner('claim_id','claims','document_id','documents');
create trigger same_owner before insert or update on public.claims for each row
  execute function public.guard_same_owner('source_document_id','documents');
create trigger same_owner before insert or update on public.applications for each row
  execute function public.guard_same_owner('resume_id','resumes','cover_letter_id','cover_letters','contact_id','contacts');
create trigger same_owner before insert or update on public.application_answers for each row
  execute function public.guard_same_owner('application_id','applications');
create trigger same_owner before insert or update on public.email_drafts for each row
  execute function public.guard_same_owner('application_id','applications','contact_email_id','contact_emails',
    'attach_resume_id','resumes','attach_cover_letter_id','cover_letters','reply_to_sent_id','sent_emails');
create trigger same_owner before insert or update on public.follow_ups for each row
  execute function public.guard_same_owner('sent_email_id','sent_emails','application_id','applications','draft_id','email_drafts');
create trigger same_owner before insert or update on public.interviews for each row
  execute function public.guard_same_owner('application_id','applications');
create trigger same_owner before insert or update on public.interview_answers for each row
  execute function public.guard_same_owner('interview_id','interviews');
create trigger same_owner before insert or update on public.contact_sources for each row
  execute function public.guard_same_owner('contact_id','contacts');
create trigger same_owner before insert or update on public.resume_versions for each row
  execute function public.guard_same_owner('resume_id','resumes');

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to app_user;
revoke execute on function public.use_credit(uuid,text,int,text,text,text,uuid) from app_user;
revoke execute on function public.refund_credit(uuid,text,text) from app_user;
revoke execute on function public.reserve_spend(uuid,text,text,bigint) from app_user;
revoke execute on function public.hit_rate_limit(text,int,int) from app_user;
revoke execute on function public.claim_background_jobs(text,int,int) from app_user;
revoke execute on function public.current_plan(uuid) from app_user;
revoke execute on function public.credit_balance(uuid) from app_user;

-- Private bucket. No storage policies: only the server's secret key can touch it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array[
  'application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip','image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
