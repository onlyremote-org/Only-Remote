-- ============================================================================
-- AUTO-APPLY FEATURE: Database Migration
-- Created: 2026-03-25
-- 
-- Creates:
--   1. auto_apply_profiles — Stores user application data, EEO info, & config
--   2. auto_applications   — Logs every auto-submitted application
--   3. Adds auto_apply_enabled column to profiles table
-- ============================================================================

-- ──────────────────────────────────────────────────────────────────
-- 1. AUTO-APPLY PROFILES (one per user, reused across applications)
-- ──────────────────────────────────────────────────────────────────
create table auto_apply_profiles (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users not null unique,
  enabled boolean default false,

  -- SECTION 1: Basic Application Data
  full_name text not null,
  email text not null,
  phone text,
  address_line1 text,
  city text,
  state text,                      -- 2-letter US state code e.g. 'CA'
  zip_code text,                   -- 5-digit e.g. '90210'
  country text default 'US',

  -- Professional Links
  linkedin_url text,
  portfolio_url text,
  github_url text,

  -- SECTION 2: Job Fit Questions
  years_of_experience integer,
  work_authorization text,         -- 'us_citizen', 'green_card', 'h1b_holder', 'need_sponsorship', 'other'
  willing_to_relocate boolean default false,
  salary_expectation_min integer,  -- Annual USD
  salary_expectation_max integer,
  earliest_start_date date,
  how_did_you_hear text default 'OnlyRemote.org',

  -- Resume reference
  active_resume_id uuid references resumes(id),

  -- Cover letter preferences
  cover_letter_tone text default 'professional',  -- 'professional', 'casual', 'enthusiastic'

  -- SECTION 3: EEO Self-Identification (Voluntary)
  gender text default 'prefer_not_to_say',
  race_ethnicity text default 'prefer_not_to_say',
  veteran_status text default 'prefer_not_to_say',
  disability_status text default 'prefer_not_to_say',

  -- SECTION 4: Pipeline Configuration
  daily_limit integer default 5,
  min_match_score integer default 70,

  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ──────────────────────────────────────────────────────────────────
-- 2. AUTO APPLICATIONS LOG (one row per submitted application)
-- ──────────────────────────────────────────────────────────────────
create table auto_applications (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users not null,
  job_id uuid references jobs(id),

  -- Job snapshot (preserved even if job is later cleaned up)
  job_title text not null,
  company_name text not null,
  apply_url text not null,

  -- Application details
  status text default 'pending',          -- 'pending', 'submitted', 'failed', 'skipped', 'manual_required'
  submission_method text,                 -- 'greenhouse_api', 'lever_api', 'email', 'manual'

  -- AI-generated content
  cover_letter text,
  match_score integer,
  match_reason text,

  -- Response tracking
  error_message text,
  submitted_at timestamptz,
  created_at timestamptz default now()
);

-- Index for fast lookups during pipeline (prevent duplicate applications)
create index idx_auto_applications_user_job on auto_applications (user_id, job_id);
create index idx_auto_applications_user_status on auto_applications (user_id, status);

-- ──────────────────────────────────────────────────────────────────
-- 3. ADD auto_apply_enabled TO PROFILES (quick check in pipeline)
-- ──────────────────────────────────────────────────────────────────
alter table profiles add column if not exists auto_apply_enabled boolean default false;

-- ──────────────────────────────────────────────────────────────────
-- 4. ROW LEVEL SECURITY
-- ──────────────────────────────────────────────────────────────────

-- auto_apply_profiles
alter table auto_apply_profiles enable row level security;

create policy "Users can view own auto-apply profile"
  on auto_apply_profiles for select
  using (auth.uid() = user_id);

create policy "Users can insert own auto-apply profile"
  on auto_apply_profiles for insert
  with check (auth.uid() = user_id);

create policy "Users can update own auto-apply profile"
  on auto_apply_profiles for update
  using (auth.uid() = user_id);

-- auto_applications
alter table auto_applications enable row level security;

create policy "Users can view own auto applications"
  on auto_applications for select
  using (auth.uid() = user_id);

-- Service role (admin) handles inserts from the CRON pipeline
-- We also allow user inserts for manual tracking if needed
create policy "Users can insert own auto applications"
  on auto_applications for insert
  with check (auth.uid() = user_id);
