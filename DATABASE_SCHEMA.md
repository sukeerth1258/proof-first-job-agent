# Database

PostgreSQL, through Supabase. There are 52 tables. The migrations in `supabase/migrations` make the schema, the access rules and the starting data (job sources, boards, plans, services and settings).

To change the database, add a **new** migration file. Files that have been applied anywhere must not be edited. `npm run db:migrate` applies what is missing and uses the Supabase CLI's own records, so `supabase db push` and it agree.

## Who can reach what

- **Browsers: nothing.** Supabase's `anon` and `authenticated` roles have no rights on any table.
- **The server, acting for a person,** switches to the role `app_user` inside a transaction with that person's ID set. Row level security then limits every query to their rows. Use `asUser(userId, …)`.
- **The server, acting for itself,** connects as the owner. This is for background work, billing and admin, and each query names its user. Use `db` or `transaction`.

In the tables, *edit* means the person's role can read and change their own rows, *read* means it can only read them, *shared* means every signed-in person can read them, and *server* means it can't reach them.

## People

| Table | Holds | Access | Columns |
| --- | --- | --- | --- |
| `users` | Copy of the sign-in account, with role and status | read | id, email, role, status, emergency_stop, created_at, updated_at |
| `profiles` | Name, contact details, notice period, theme | edit | user_id, full_name, contact_email, phone, country, city, headline, summary, linkedin_url, github_url, github_verified_at, github_challenge, portfolio_url, notice_period_days, available_from, work_authorization, theme, onboarding_completed_at, created_at, updated_at |
| `preferences` | What they are looking for, and their daily email limit | edit | user_id, roles, industries, companies, countries, cities, workplace_types, employment_types, experience_level, years_experience, salary_min, salary_currency, needs_visa_sponsorship, startup_friendly, daily_email_limit, updated_at |
| `oauth_connections` | Encrypted Gmail tokens | read | id, user_id, provider, account_email, scopes, access_token_enc, refresh_token_enc, expires_at, status, created_at, updated_at |
| `extension_tokens` | Hashes of pairing tokens | read | id, user_id, token_hash, label, expires_at, last_used_at, revoked_at, created_at |
| `notifications` | Messages inside the app | read, mark as read | id, user_id, kind, title, body, href, dedupe_key, read_at, created_at |

## Proof

| Table | Holds | Access | Columns |
| --- | --- | --- | --- |
| `documents` | Uploaded files. The bytes are in Storage | edit | id, user_id, kind, filename, mime, size_bytes, sha256, storage_path, extracted_text, extraction_status, extraction_error, created_at |
| `claims` | Things the person says they have done | edit | id, user_id, kind, title, description, data, status, confidence, origin, source_document_id, source_quote, user_confirmed_at, last_verified_at, created_at, updated_at |
| `evidence` | What supports a claim | edit | id, user_id, claim_id, type, title, url, document_id, note, check_status, check_detail, checked_at, created_at |

## Jobs

| Table | Holds | Access | Columns |
| --- | --- | --- | --- |
| `sources` | Places vacancies come from | shared | id, name, kind, coverage, requires_credentials, enabled, docs_url, last_run_at, last_status, last_error, sort |
| `source_boards` | Employers' boards we read | shared | id, source_id, board_token, company_name, company_domain, enabled, last_synced_at, last_status, last_error, last_count |
| `source_runs` | Each search or refresh, and how it went | server | id, source_id, user_id, search_id, query, status, found, inserted, error, started_at, finished_at |
| `jobs` | Vacancies, with status and reasons | shared | id, source_id, external_id, board_token, company_id, company_name, title, description, department, location, country, city, workplace_type, employment_type, experience_level, salary_min, salary_max, salary_currency, salary_period, salary_estimated, visa_sponsorship, tags, url, apply_url, questions, posted_at, source_updated_at, expires_at, first_seen_at, last_seen_at, closed_at, dedupe_key, duplicate_of, verification_status, verification_reasons, verified_at, search |
| `job_sources` | Every place a vacancy was seen | shared | job_id, source_id, url, first_seen_at, last_seen_at |
| `job_checks` | History of checks | shared | id, job_id, status, reasons, checked_at |
| `saved_jobs` | Saved vacancies | edit | user_id, job_id, created_at |
| `job_matches` | Score and its parts | read | user_id, job_id, score, breakdown, computed_at |

## Companies and contacts

| Table | Holds | Access | Columns |
| --- | --- | --- | --- |
| `companies` | Employers, with where each fact came from | shared | id, name, normalized_name, domain, website, careers_url, description, industry, headquarters, locations, size, founded, facts, verification_status, verification_reasons, research_status, research_error, last_researched_at, created_at, updated_at |
| `company_leadership` | Leaders the company or Wikidata names | shared | id, company_id, full_name, title, department, profile_url, source_url, source_kind, evidence_quote, confidence, last_checked_at |
| `contacts` | People looked up by this user | edit | id, user_id, company_id, full_name, title, department, profile_url, relevance_tier, confidence, saved, last_checked_at, created_at |
| `contact_sources` | Where each was found | edit | id, user_id, contact_id, kind, url, quote, found_at |
| `contact_emails` | Addresses, with origin, status and date checked | read | id, user_id, contact_id, email, origin, provider, source_url, method, status, confidence, last_checked_at, created_at |
| `email_verifications` | Each check of an address | read | id, user_id, contact_email_id, provider, status, detail, checked_at |
| `do_not_contact` | Hashes of addresses never to write to. No `user_id` means it applies to everyone | read | id, user_id, email_hash, reason, created_at |

## Writing

| Table | Holds | Access | Columns |
| --- | --- | --- | --- |
| `resumes` | Current resume content | edit | id, user_id, job_id, title, template, content, version, generator, created_at, updated_at |
| `resume_versions` | Every saved version | edit | id, user_id, resume_id, version, template, content, created_at |
| `cover_letters` | Letters | edit | id, user_id, job_id, title, paragraphs, version, generator, created_at, updated_at |
| `portfolios` | One per person | edit | id, user_id, slug, template, content, published, published_content, published_at, custom_domain, created_at, updated_at |

## Applications

| Table | Holds | Access | Columns |
| --- | --- | --- | --- |
| `applications` | One per person and vacancy | edit | id, user_id, job_id, status, resume_id, cover_letter_id, contact_id, include_portfolio, prepare_error, submitted_at, created_at, updated_at |
| `application_answers` | Answers to the employer's questions | edit | id, user_id, application_id, field_name, label, field_type, required, options, answer, source, claim_ids, position, updated_at |
| `application_events` | History and notes | read | id, user_id, application_id, type, from_status, to_status, body, created_at |
| `approvals` | What was approved, exactly, and its hash | read | id, user_id, subject_type, subject_id, decision, snapshot, snapshot_hash, decided_at, effective_at, revoked_at |
| `application_submissions` | Each attempt, and how it was confirmed | read | id, user_id, application_id, approval_id, method, status, application_url, snapshot, filled_fields, external_application_id, confirmation_source, confirmation_detail, error, created_at, submitted_at, confirmed_at, updated_at |
| `interviews` | Date, place, preparation | edit | id, user_id, application_id, scheduled_at, duration_minutes, location, status, prep, notes, created_at, updated_at |
| `interview_answers` | Practice answers and feedback | edit | id, user_id, interview_id, question, answer, feedback, created_at |

## Email

| Table | Holds | Access | Columns |
| --- | --- | --- | --- |
| `email_drafts` | Drafts | edit | id, user_id, kind, job_id, application_id, contact_email_id, reply_to_sent_id, to_email, to_name, to_title, subject, body, claim_ids, attach_resume_id, attach_cover_letter_id, generator, status, error, created_at, updated_at |
| `sent_emails` | What was sent, with Gmail's message ID | read | id, user_id, draft_id, approval_id, kind, job_id, application_id, to_email, to_name, subject, body, status, gmail_message_id, gmail_thread_id, error, created_at, sent_at, replied_at |
| `follow_ups` | Reminders | edit | id, user_id, sent_email_id, application_id, due_at, status, draft_id, reminded_at, created_at |

## Money

| Table | Holds | Access | Columns |
| --- | --- | --- | --- |
| `plans` | Plans, prices and allowances | shared | id, name, description, price_minor, currency, allowances, razorpay_plan_id, active, sort, updated_at |
| `subscriptions` | Razorpay subscriptions | read | id, user_id, plan_id, status, razorpay_subscription_id, current_start, current_end, cancel_at_period_end, created_at, updated_at |
| `payments` | Payments | read | id, user_id, subscription_id, provider, provider_payment_id, amount_minor, currency, status, created_at |
| `credit_log` | Credits used, refunded and given | read | id, user_id, bucket, delta, kind, reason, ref_type, ref_id, idempotency_key, created_at |
| `budgets` | The person's monthly limit on service costs | read | user_id, monthly_limit_micros, updated_at |
| `provider_usage` | What each outside call cost | read | id, user_id, provider, operation, status, cost_micros, units, latency_ms, error, created_at |
| `provider_configs` | Paid services: on or off, cost, health | server | id, name, category, enabled, cost_micros_per_call, last_ok_at, last_error, last_error_at, updated_at |

## Running the site

| Table | Holds | Access | Columns |
| --- | --- | --- | --- |
| `employer_api_credentials` | Encrypted keys issued by employers | server | id, source_id, board_token, api_key_enc, authorised_by, enabled, created_at |
| `background_jobs` | The job queue | server | id, type, payload, user_id, status, priority, attempts, max_attempts, run_at, locked_until, locked_by, idempotency_key, last_error, created_at, finished_at |
| `audit_log` | Important actions. Can't be changed or deleted | server | id, user_id, actor, action, subject_type, subject_id, detail, created_at |
| `error_log` | Errors, by request | server | id, request_id, scope, message, stack, user_id, created_at |
| `webhook_events` | Events already handled | server | provider, event_id, type, received_at |
| `rate_limits` | Request counts | server | key, window_start, count |
| `app_config` | Site settings | server | key, value, description, updated_at |

## Rules the database enforces itself

These hold even if application code is wrong.

| Rule | How |
| --- | --- |
| An application is `submitted` only with a confirmed submission | Triggers on `applications` |
| A confirmed submission says how it was confirmed | Check constraint |
| One open and one confirmed submission per application | Partial unique indexes |
| Submissions and sent emails need an approval | Required `approval_id` |
| One live approval per application or email | Partial unique index |
| The same person isn't emailed twice about the same job | Partial unique index on `sent_emails` |
| One follow-up per email | Unique constraint |
| `sent` needs Gmail's message ID and a time | Check constraint |
| An address can't have a checked status without a check date | Check constraint |
| An address called public needs a source link | Check constraint |
| Only the server can mark a claim or its evidence as checked | Triggers |
| A row can't point at someone else's rows | `guard_same_owner` triggers |
| The audit log can't be changed or deleted | Trigger |
| A credit is charged once and refunded once per key | `use_credit`, `refund_credit` |

## Files

Uploads are in a private Storage bucket called `documents`, made by the second migration. It has no access policies, so only the server's secret key can read it.
