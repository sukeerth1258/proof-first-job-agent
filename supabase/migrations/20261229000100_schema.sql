-- Proof-First schema.
--
-- Access model: the browser never talks to these tables. `anon` and
-- `authenticated` (the roles PostgREST uses) get no privileges at all. The
-- server connects as the owner and, for anything done on behalf of a user,
-- switches to `app_user` inside a transaction with app.user_id set. Row Level
-- Security then applies to the server's own queries. See 20261229000200_rls.sql.

create or replace function public.current_user_id() returns uuid
language sql stable
as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- identity

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'user' check (role in ('user','admin')),
  status text not null default 'active' check (status in ('active','suspended')),
  emergency_stop boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  full_name text not null default '' check (length(full_name) <= 200),
  contact_email text,
  phone text,
  country text,
  city text,
  headline text,
  summary text,
  linkedin_url text,
  github_url text,
  github_verified_at timestamptz,
  github_challenge text,
  portfolio_url text,
  notice_period_days int check (notice_period_days between 0 and 365),
  available_from date,
  work_authorization jsonb not null default '[]',
  theme text not null default 'system' check (theme in ('light','dark','system')),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.preferences (
  user_id uuid primary key references public.users(id) on delete cascade,
  roles text[] not null default '{}',
  industries text[] not null default '{}',
  companies text[] not null default '{}',
  countries text[] not null default '{}',
  cities text[] not null default '{}',
  workplace_types text[] not null default '{}',
  employment_types text[] not null default '{}',
  experience_level text,
  years_experience numeric(4,1) check (years_experience between 0 and 60),
  salary_min bigint check (salary_min >= 0),
  salary_currency text not null default 'INR' check (salary_currency ~ '^[A-Z]{3}$'),
  needs_visa_sponsorship boolean not null default false,
  startup_friendly boolean not null default false,
  daily_email_limit int not null default 10 check (daily_email_limit between 0 and 50),
  updated_at timestamptz not null default now()
);

create table public.oauth_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  provider text not null check (provider in ('google')),
  account_email text not null,
  scopes text[] not null default '{}',
  access_token_enc text not null,
  refresh_token_enc text,
  expires_at timestamptz not null,
  status text not null default 'active' check (status in ('active','revoked','error')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

create table public.extension_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  token_hash text not null unique,
  label text not null default 'Chrome extension',
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.extension_tokens (user_id);

-- ------------------------------------------------------- documents & proof

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null check (kind in ('resume_upload','evidence','linkedin_export','image')),
  filename text not null check (length(filename) <= 255),
  mime text not null,
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 10485760),
  sha256 text not null,
  storage_path text not null unique,
  extracted_text text,
  extraction_status text not null default 'none'
    check (extraction_status in ('none','queued','running','done','failed')),
  extraction_error text,
  created_at timestamptz not null default now()
);
create index on public.documents (user_id, created_at desc);

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null check (kind in
    ('education','experience','internship','project','certification','skill','achievement')),
  title text not null check (length(title) between 1 and 300),
  description text not null default '' check (length(description) <= 6000),
  data jsonb not null default '{}',
  status text not null default 'unverified' check (status in
    ('verified','user_confirmed','unverified','needs_evidence','rejected')),
  confidence numeric(3,2) not null default 0.5 check (confidence between 0 and 1),
  origin text not null default 'user' check (origin in ('user','resume','github','linkedin')),
  source_document_id uuid references public.documents(id) on delete set null,
  source_quote text,
  user_confirmed_at timestamptz,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A claim can only be usable once a person has confirmed it.
  constraint claims_confirmed check (
    status not in ('verified','user_confirmed') or user_confirmed_at is not null)
);
create index on public.claims (user_id, kind, status);

create table public.evidence (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  claim_id uuid not null references public.claims(id) on delete cascade,
  type text not null check (type in ('url','file','github_repo','note')),
  title text not null,
  url text,
  document_id uuid references public.documents(id) on delete cascade,
  note text,
  check_status text not null default 'unchecked'
    check (check_status in ('unchecked','supports','reachable','unreachable')),
  check_detail text,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint evidence_has_source check (
    (type in ('url','github_repo') and url is not null)
    or (type = 'file' and document_id is not null)
    or (type = 'note' and note is not null))
);
create index on public.evidence (claim_id);
create index on public.evidence (user_id);

-- ------------------------------------------------------- companies & jobs

create table public.sources (
  id text primary key,
  name text not null,
  kind text not null check (kind in ('ats_board','aggregator')),
  coverage text not null,
  requires_credentials boolean not null default false,
  enabled boolean not null default true,
  docs_url text,
  last_run_at timestamptz,
  last_status text check (last_status in ('ok','partial','failed','not_configured')),
  last_error text,
  sort int not null default 100
);

create table public.source_boards (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.sources(id) on delete cascade,
  board_token text not null,
  company_name text not null,
  company_domain text,
  enabled boolean not null default true,
  last_synced_at timestamptz,
  last_status text,
  last_error text,
  last_count int,
  unique (source_id, board_token)
);

create table public.source_runs (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.sources(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  search_id uuid,
  query jsonb not null default '{}',
  status text not null check (status in ('ok','partial','failed','not_configured')),
  found int not null default 0,
  inserted int not null default 0,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on public.source_runs (source_id, started_at desc);
create index on public.source_runs (search_id);
create index on public.source_runs (user_id);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text not null,
  domain text unique,
  website text,
  careers_url text,
  description text,
  industry text,
  headquarters text,
  locations text[] not null default '{}',
  size text,
  founded text,
  -- field -> {value, source_url, source, checked_at}
  facts jsonb not null default '{}',
  verification_status text not null default 'unverified'
    check (verification_status in ('verified','likely','unverified')),
  verification_reasons jsonb not null default '[]',
  research_status text not null default 'none'
    check (research_status in ('none','queued','running','done','partial','failed')),
  research_error text,
  last_researched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.companies (normalized_name);

create table public.company_leadership (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  full_name text not null,
  title text not null,
  department text,
  profile_url text,
  source_url text not null,
  source_kind text not null check (source_kind in ('company_site','wikidata','provider')),
  evidence_quote text,
  confidence numeric(3,2) not null check (confidence between 0 and 1),
  last_checked_at timestamptz not null default now(),
  unique (company_id, full_name, title)
);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.sources(id),
  external_id text not null,
  board_token text,
  company_id uuid references public.companies(id) on delete set null,
  company_name text not null,
  title text not null,
  description text not null default '',
  department text,
  location text,
  country text,
  city text,
  workplace_type text check (workplace_type in ('remote','hybrid','onsite')),
  employment_type text check (employment_type in
    ('full_time','part_time','contract','internship','temporary')),
  experience_level text check (experience_level in
    ('intern','entry','mid','senior','lead','executive')),
  -- Hourly pay comes with cents.
  salary_min numeric(14,2),
  salary_max numeric(14,2),
  salary_currency text,
  salary_period text check (salary_period in ('year','month','week','day','hour')),
  salary_estimated boolean not null default false,
  visa_sponsorship boolean,
  tags text[] not null default '{}',
  url text not null,
  apply_url text not null,
  questions jsonb,
  posted_at timestamptz,
  source_updated_at timestamptz,
  expires_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  closed_at timestamptz,
  dedupe_key text not null,
  duplicate_of uuid references public.jobs(id) on delete set null,
  verification_status text not null default 'unverified' check (verification_status in
    ('verified','likely_genuine','needs_review','expired','closed','suspicious','unverified')),
  verification_reasons jsonb not null default '[]',
  verified_at timestamptz,
  search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title,'')), 'A') ||
    setweight(to_tsvector('english', coalesce(company_name,'')), 'B') ||
    setweight(to_tsvector('english', coalesce(location,'') || ' ' || coalesce(department,'')), 'C') ||
    setweight(to_tsvector('english', left(coalesce(description,''), 20000)), 'D')
  ) stored,
  unique (source_id, external_id)
);
create index jobs_search_idx on public.jobs using gin (search);
create index on public.jobs (dedupe_key);
create index on public.jobs (company_id);
create index on public.jobs (posted_at desc nulls last);
create index on public.jobs (duplicate_of) where duplicate_of is not null;
create index on public.jobs (country);

create table public.job_sources (
  job_id uuid not null references public.jobs(id) on delete cascade,
  source_id text not null references public.sources(id),
  url text not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (job_id, source_id, url)
);

create table public.job_checks (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  status text not null,
  reasons jsonb not null,
  checked_at timestamptz not null default now()
);
create index on public.job_checks (job_id, checked_at desc);

create table public.saved_jobs (
  user_id uuid not null references public.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

create table public.job_matches (
  user_id uuid not null references public.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  score int check (score between 0 and 100),
  breakdown jsonb not null,
  computed_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

-- --------------------------------------------------------------- contacts
-- Scoped to the user who looked them up. We do not build a shared people
-- database out of other customers' provider results.

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  full_name text not null,
  title text,
  department text,
  profile_url text,
  relevance_tier int check (relevance_tier between 1 and 4),
  confidence numeric(3,2) not null default 0.5 check (confidence between 0 and 1),
  saved boolean not null default false,
  last_checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, company_id, full_name)
);
create index on public.contacts (company_id);

create table public.contact_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  kind text not null,
  url text,
  quote text,
  found_at timestamptz not null default now(),
  unique nulls not distinct (contact_id, kind, url)
);
create index on public.contact_sources (user_id);

create table public.contact_emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  origin text not null check (origin in ('public','provider','inferred','user')),
  provider text,
  source_url text,
  method text not null,
  status text not null default 'unverified'
    check (status in ('valid','accept_all','unknown','invalid','unverified')),
  confidence int check (confidence between 0 and 100),
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (contact_id, email),
  -- Anything other than "unverified" must come from an actual check.
  constraint contact_emails_checked check (status = 'unverified' or last_checked_at is not null),
  constraint contact_emails_public_has_source check (origin <> 'public' or source_url is not null)
);
create index on public.contact_emails (user_id);

create table public.email_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  contact_email_id uuid not null references public.contact_emails(id) on delete cascade,
  provider text not null,
  status text not null,
  detail jsonb not null default '{}',
  checked_at timestamptz not null default now()
);
create index on public.email_verifications (contact_email_id);
create index on public.email_verifications (user_id);

-- user_id null = platform-wide suppression. Addresses are stored hashed.
create table public.do_not_contact (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  email_hash text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  unique nulls not distinct (user_id, email_hash)
);
create index on public.do_not_contact (email_hash);

-- ------------------------------------------------------ generated material

create table public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  title text not null,
  template text not null default 'classic' check (template in ('classic','modern','compact')),
  content jsonb not null,
  version int not null default 1,
  generator text not null check (generator in ('claude','assembled','manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.resumes (user_id, updated_at desc);

create table public.resume_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  resume_id uuid not null references public.resumes(id) on delete cascade,
  version int not null,
  template text not null,
  content jsonb not null,
  created_at timestamptz not null default now(),
  unique (resume_id, version)
);
create index on public.resume_versions (user_id);

create table public.cover_letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  title text not null,
  paragraphs jsonb not null,
  version int not null default 1,
  generator text not null check (generator in ('claude','manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.cover_letters (user_id, updated_at desc);

create table public.portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
  template text not null default 'folio' check (template in ('folio','ledger','studio')),
  content jsonb not null,
  published boolean not null default false,
  published_content jsonb,
  published_at timestamptz,
  custom_domain text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------- applications

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete restrict,
  status text not null default 'saved' check (status in
    ('saved','preparing','ready_for_review','approved','submitted','confirmation_pending',
     'application_failed','interview','rejected','offer','withdrawn')),
  resume_id uuid references public.resumes(id) on delete set null,
  cover_letter_id uuid references public.cover_letters(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  include_portfolio boolean not null default true,
  prepare_error text,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_id)
);
create index on public.applications (user_id, status);
create index on public.applications (job_id);

create table public.application_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  field_name text not null,
  label text not null,
  field_type text not null,
  required boolean not null default false,
  options jsonb not null default '[]',
  answer text,
  source text not null check (source in ('profile','claims','claude','user','missing')),
  claim_ids uuid[] not null default '{}',
  position int not null default 0,
  updated_at timestamptz not null default now(),
  unique (application_id, field_name)
);
create index on public.application_answers (user_id);

create table public.application_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  type text not null check (type in ('status','note','submission','email','interview','system')),
  from_status text,
  to_status text,
  body text,
  created_at timestamptz not null default now()
);
create index on public.application_events (application_id, created_at desc);
create index on public.application_events (user_id);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  subject_type text not null check (subject_type in ('application','email')),
  subject_id uuid not null,
  decision text not null check (decision in ('approved','skipped')),
  -- Exactly what the person saw when they decided.
  snapshot jsonb not null,
  snapshot_hash text not null,
  decided_at timestamptz not null default now(),
  effective_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index on public.approvals (user_id, subject_type, subject_id, decided_at desc);
create unique index approvals_one_live on public.approvals (subject_type, subject_id)
  where revoked_at is null;

create table public.application_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  approval_id uuid not null references public.approvals(id),
  method text not null check (method in ('employer_api','extension','manual')),
  status text not null default 'prepared' check (status in
    ('prepared','form_opened','form_filled','submit_pressed','confirmed','failed','manual_action_required')),
  application_url text not null,
  snapshot jsonb not null,
  filled_fields jsonb,
  external_application_id text,
  confirmation_source text check (confirmation_source in ('employer_api','page_detected','user_reported')),
  confirmation_detail text,
  error text,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  confirmed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint confirmed_has_source check (
    status <> 'confirmed' or (confirmation_source is not null and confirmed_at is not null))
);
create index on public.application_submissions (user_id);
create unique index one_confirmed_submission on public.application_submissions (application_id)
  where status = 'confirmed';
create unique index one_open_submission on public.application_submissions (application_id)
  where status in ('prepared','form_opened','form_filled','submit_pressed');

-- "Submitted" is a fact about the employer's side, so the database refuses it
-- without a confirmed submission row.
create or replace function public.guard_submitted_status() returns trigger
language plpgsql as $$
begin
  if new.status = 'submitted' and new.status is distinct from old.status
     and not exists (select 1 from public.application_submissions s
                     where s.application_id = new.id and s.status = 'confirmed') then
    raise exception 'application % has no confirmed submission', new.id
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger applications_guard_submitted before update on public.applications
  for each row execute function public.guard_submitted_status();
create or replace function public.guard_submitted_insert() returns trigger
language plpgsql as $$
begin
  if new.status = 'submitted' then
    raise exception 'applications cannot be created as submitted' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger applications_guard_insert before insert on public.applications
  for each row execute function public.guard_submitted_insert();

-- ------------------------------------------------------------------ email

create table public.email_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null default 'outreach' check (kind in ('outreach','follow_up')),
  job_id uuid references public.jobs(id) on delete set null,
  application_id uuid references public.applications(id) on delete cascade,
  contact_email_id uuid references public.contact_emails(id) on delete set null,
  reply_to_sent_id uuid,
  to_email text not null check (to_email = lower(to_email)),
  to_name text,
  to_title text,
  subject text not null default '' check (length(subject) <= 300 and subject !~ '[\r\n]'),
  body text not null default '' check (length(body) <= 20000),
  claim_ids uuid[] not null default '{}',
  attach_resume_id uuid references public.resumes(id) on delete set null,
  attach_cover_letter_id uuid references public.cover_letters(id) on delete set null,
  generator text not null default 'manual' check (generator in ('claude','manual')),
  status text not null default 'draft' check (status in ('draft','approved','sending','sent','failed','unknown')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.email_drafts (user_id, updated_at desc);

create table public.sent_emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  draft_id uuid not null unique references public.email_drafts(id) on delete restrict,
  approval_id uuid not null references public.approvals(id),
  kind text not null,
  job_id uuid references public.jobs(id) on delete set null,
  application_id uuid references public.applications(id) on delete set null,
  to_email text not null,
  to_name text,
  subject text not null,
  body text not null,
  -- 'sending' is written before Gmail is called; 'unknown' means the outcome
  -- could not be determined and a person has to look before anything is resent.
  status text not null check (status in ('sending','sent','failed','unknown')),
  gmail_message_id text,
  gmail_thread_id text,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  replied_at timestamptz,
  constraint sent_has_message_id check (status <> 'sent' or (gmail_message_id is not null and sent_at is not null))
);
create index on public.sent_emails (user_id, created_at desc);
-- One outreach and one follow-up per person per job, ever.
create unique index sent_emails_no_duplicates on public.sent_emails (user_id, to_email, kind, job_id)
  nulls not distinct where status in ('sending','sent','unknown');
alter table public.email_drafts add constraint email_drafts_reply_fk
  foreign key (reply_to_sent_id) references public.sent_emails(id) on delete set null;

create table public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  sent_email_id uuid not null references public.sent_emails(id) on delete cascade,
  application_id uuid references public.applications(id) on delete cascade,
  due_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','due','drafted','sent','cancelled')),
  draft_id uuid references public.email_drafts(id) on delete set null,
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (sent_email_id)
);
create index on public.follow_ups (user_id, due_at);

create table public.interviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  scheduled_at timestamptz,
  duration_minutes int not null default 45 check (duration_minutes between 5 and 600),
  location text,
  status text not null default 'preparing' check (status in ('preparing','scheduled','completed','cancelled')),
  prep jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.interviews (user_id, scheduled_at);

create table public.interview_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  interview_id uuid not null references public.interviews(id) on delete cascade,
  question text not null,
  answer text not null,
  feedback jsonb,
  created_at timestamptz not null default now()
);
create index on public.interview_answers (interview_id);
create index on public.interview_answers (user_id);

-- ----------------------------------------------------------------- money

create table public.plans (
  id text primary key,
  name text not null,
  description text not null default '',
  price_minor int not null check (price_minor >= 0),
  currency text not null default 'INR',
  -- bucket -> monthly allowance
  allowances jsonb not null,
  razorpay_plan_id text,
  active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  plan_id text not null references public.plans(id),
  status text not null check (status in
    ('created','authenticated','active','pending','halted','cancelled','completed','expired')),
  razorpay_subscription_id text not null unique,
  current_start timestamptz,
  current_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.subscriptions (user_id, status);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  provider text not null default 'razorpay',
  provider_payment_id text not null unique,
  amount_minor int not null,
  currency text not null,
  status text not null,
  created_at timestamptz not null default now()
);
create index on public.payments (user_id, created_at desc);

create table public.budgets (
  user_id uuid primary key references public.users(id) on delete cascade,
  monthly_limit_micros bigint not null default 2000000 check (monthly_limit_micros >= 0),
  updated_at timestamptz not null default now()
);

create table public.credit_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  bucket text not null check (bucket in ('application_packs','emails','contact_lookups','ai_documents')),
  delta int not null check (delta <> 0),
  kind text not null check (kind in ('use','refund','grant')),
  reason text not null,
  ref_type text,
  ref_id uuid,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
create index on public.credit_log (user_id, bucket, created_at desc);

-- What each outside call cost us, in millionths of a US dollar.
create table public.provider_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  provider text not null,
  operation text not null,
  status text not null check (status in ('reserved','ok','failed')),
  cost_micros bigint not null default 0 check (cost_micros >= 0),
  units jsonb not null default '{}',
  latency_ms int,
  error text,
  created_at timestamptz not null default now()
);
create index on public.provider_usage (user_id, created_at desc);
create index on public.provider_usage (provider, created_at desc);

create table public.provider_configs (
  id text primary key,
  name text not null,
  category text not null check (category in ('jobs','contacts','ai','email','payments')),
  enabled boolean not null default true,
  cost_micros_per_call bigint not null default 0,
  last_ok_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Keys an employer has issued to us so applications can go through their ATS.
create table public.employer_api_credentials (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.sources(id),
  board_token text not null,
  api_key_enc text not null,
  authorised_by text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (source_id, board_token)
);

-- ------------------------------------------------------------- operations

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  href text,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index on public.notifications (user_id, created_at desc);

create table public.background_jobs (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  payload jsonb not null default '{}',
  user_id uuid references public.users(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','running','done','dead')),
  priority int not null default 100,
  attempts int not null default 0,
  max_attempts int not null default 4,
  run_at timestamptz not null default now(),
  locked_until timestamptz,
  locked_by text,
  idempotency_key text,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index background_jobs_ready on public.background_jobs (priority, run_at) where status = 'queued';
create index on public.background_jobs (status, locked_until);
create index on public.background_jobs (user_id);
create unique index background_jobs_idem on public.background_jobs (idempotency_key)
  where idempotency_key is not null and status in ('queued','running');

create table public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid,
  actor text not null check (actor in ('user','admin','system','extension')),
  action text not null,
  subject_type text,
  subject_id text,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.audit_log (user_id, created_at desc);
create index on public.audit_log (created_at desc);

create or replace function public.audit_log_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_log is append-only' using errcode = 'insufficient_privilege';
end $$;
create trigger audit_log_no_change before update or delete on public.audit_log
  for each row execute function public.audit_log_append_only();

create table public.error_log (
  id bigint generated always as identity primary key,
  request_id text,
  scope text not null,
  message text not null,
  stack text,
  user_id uuid,
  created_at timestamptz not null default now()
);
create index on public.error_log (created_at desc);

create table public.webhook_events (
  provider text not null,
  event_id text not null,
  type text not null,
  received_at timestamptz not null default now(),
  primary key (provider, event_id)
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

create table public.app_config (
  key text primary key,
  value jsonb not null,
  description text not null default '',
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['users','profiles','preferences','oauth_connections','claims','companies',
    'resumes','cover_letters','portfolios','applications','application_answers','application_submissions',
    'email_drafts','interviews','plans','subscriptions','budgets','provider_configs','app_config']
  loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- -------------------------------------------------------------- functions

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.users (id, email) values (new.id, coalesce(new.email, ''));
  insert into public.profiles (user_id, full_name, contact_email)
    values (new.id, left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), 200), new.email);
  insert into public.preferences (user_id) values (new.id);
  insert into public.budgets (user_id, monthly_limit_micros)
    values (new.id, coalesce((select (value#>>'{}')::bigint from public.app_config where key = 'default_monthly_budget_micros'), 2000000));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.users set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- The plan and billing window that apply to a user right now.
create or replace function public.current_plan(p_user uuid)
returns table (plan_id text, period_start timestamptz, period_end timestamptz)
language sql stable set search_path = '' as $$
  select c.plan_id, c.period_start, c.period_end from (
    select s.plan_id, s.current_start as period_start, s.current_end as period_end, 0 as pri
      from public.subscriptions s
     where s.user_id = p_user and s.current_start is not null and s.current_end > now()
       and s.status in ('active','authenticated','pending','cancelled')
    union all
    select 'free', date_trunc('month', now(), 'UTC'), date_trunc('month', now(), 'UTC') + interval '1 month', 1
  ) c order by c.pri, c.period_end desc limit 1
$$;

create or replace function public.credit_balance(p_user uuid)
returns table (bucket text, allowance int, used int, remaining int)
language sql stable set search_path = '' as $$
  with cp as (select * from public.current_plan(p_user)),
  a as (select e.key as bucket, e.value::int as allowance
          from cp join public.plans p on p.id = cp.plan_id, jsonb_each_text(p.allowances) e),
  u as (select c.bucket, -sum(c.delta)::int as used
          from public.credit_log c, cp
         where c.user_id = p_user and c.created_at >= cp.period_start
         group by c.bucket)
  select a.bucket, a.allowance, coalesce(u.used, 0), a.allowance - coalesce(u.used, 0)
    from a left join u using (bucket) order by a.bucket
$$;

-- Returns 'ok', 'duplicate' (already charged for this key) or 'insufficient'.
create or replace function public.use_credit(
  p_user uuid, p_bucket text, p_amount int, p_key text, p_reason text,
  p_ref_type text default null, p_ref_id uuid default null) returns text
language plpgsql set search_path = '' as $$
declare v_remaining int; v_key text := p_key; v_round int := 1;
begin
  if p_amount <= 0 then raise exception 'amount must be positive'; end if;
  perform 1 from public.users where id = p_user for update;
  if not found then raise exception 'unknown user'; end if;
  -- A refunded charge no longer covers the work, so trying again is charged as a new round.
  while exists (select 1 from public.credit_log where user_id = p_user and idempotency_key = v_key) loop
    if not exists (select 1 from public.credit_log where user_id = p_user and idempotency_key = 'refund:' || v_key) then
      return 'duplicate';
    end if;
    v_round := v_round + 1;
    v_key := p_key || '#' || v_round;
  end loop;
  select remaining into v_remaining from public.credit_balance(p_user) where bucket = p_bucket;
  if coalesce(v_remaining, 0) < p_amount then return 'insufficient'; end if;
  insert into public.credit_log (user_id, bucket, delta, kind, reason, ref_type, ref_id, idempotency_key)
    values (p_user, p_bucket, -p_amount, 'use', p_reason, p_ref_type, p_ref_id, v_key);
  return 'ok';
end $$;

-- Refunds at most once per charge. Returns whether anything was refunded.
create or replace function public.refund_credit(p_user uuid, p_key text, p_reason text) returns boolean
language plpgsql set search_path = '' as $$
declare v_inserted int; v_key text := p_key; v_round int := 1;
begin
  perform 1 from public.users where id = p_user for update;
  while exists (select 1 from public.credit_log where user_id = p_user and idempotency_key = 'refund:' || v_key) loop
    v_round := v_round + 1;
    v_key := p_key || '#' || v_round;
  end loop;
  insert into public.credit_log (user_id, bucket, delta, kind, reason, ref_type, ref_id, idempotency_key)
    select user_id, bucket, -delta, 'refund', p_reason, ref_type, ref_id, 'refund:' || idempotency_key
      from public.credit_log where user_id = p_user and idempotency_key = v_key and kind = 'use';
  get diagnostics v_inserted = row_count;
  return v_inserted > 0;
end $$;

-- Reserves provider spend against the user's own monthly budget. Null = over budget.
create or replace function public.reserve_spend(
  p_user uuid, p_provider text, p_operation text, p_cost bigint) returns uuid
language plpgsql set search_path = '' as $$
declare v_limit bigint; v_spent bigint; v_id uuid;
begin
  if p_user is not null then
    select monthly_limit_micros into v_limit from public.budgets where user_id = p_user for update;
    select coalesce(sum(cost_micros), 0) into v_spent from public.provider_usage
      where user_id = p_user and created_at >= date_trunc('month', now(), 'UTC');
    if v_spent + p_cost > coalesce(v_limit, 0) then return null; end if;
  end if;
  insert into public.provider_usage (user_id, provider, operation, status, cost_micros)
    values (p_user, p_provider, p_operation, 'reserved', p_cost) returning id into v_id;
  return v_id;
end $$;

create or replace function public.hit_rate_limit(p_key text, p_window_seconds int, p_max int) returns boolean
language plpgsql set search_path = '' as $$
declare v_window timestamptz; v_count int;
begin
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limits (key, window_start, count) values (p_key, v_window, 1)
    on conflict (key, window_start) do update set count = public.rate_limits.count + 1
    returning count into v_count;
  return v_count > p_max;
end $$;

create or replace function public.claim_background_jobs(p_worker text, p_limit int, p_lease_seconds int)
returns setof public.background_jobs
language sql set search_path = '' as $$
  update public.background_jobs b
     set status = 'running', attempts = b.attempts + 1, locked_by = p_worker,
         locked_until = now() + make_interval(secs => p_lease_seconds)
   where b.id in (
     select id from public.background_jobs
      where (status = 'queued' and run_at <= now())
         or (status = 'running' and locked_until < now() and attempts < max_attempts)
      order by priority, run_at
      limit p_limit for update skip locked)
  returning b.*
$$;
