-- Trigger functions look names up in a fixed place, whatever the session has set.
-- current_user_id() is left out: it names nothing outside pg_catalog, and a fixed
-- path would stop PostgreSQL folding it into every row level security check.
alter function public.touch_updated_at() set search_path = '';
alter function public.guard_submitted_status() set search_path = '';
alter function public.guard_submitted_insert() set search_path = '';
alter function public.audit_log_append_only() set search_path = '';
alter function public.guard_claim_verified() set search_path = '';
alter function public.guard_evidence_check() set search_path = '';
