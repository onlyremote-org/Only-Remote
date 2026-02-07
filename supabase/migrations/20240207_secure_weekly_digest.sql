-- Enable Row Level Security (RLS) on weekly_digest_jobs
-- This implicitly denies all access to public/anon/authenticated users
-- because no policies are defined.
-- The service_role (admin) key bypasses RLS and can still read/write.

alter table "weekly_digest_jobs" enable row level security;
