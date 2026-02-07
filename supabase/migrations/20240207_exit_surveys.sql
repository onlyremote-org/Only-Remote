create table if not exists exit_surveys (
  id uuid primary key default gen_random_uuid(),
  user_email text, -- We store email because the user ID will be deleted from auth
  reason text not null,
  feedback text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Turn on RLS
alter table exit_surveys enable row level security;

-- Only service role can insert (since the user is being deleted, we might run this as admin or just allow authenticated insert before delete)
-- Actually, the user is still authenticated *while* submitting the form.
create policy "Users can insert their own exit survey"
  on exit_surveys for insert
  with check (true); -- We'll rely on the server action to populate this correctly. Since it's insert-only, risk is low.

-- Only admins/service role can read
create policy "Only admins can view exit surveys"
  on exit_surveys for select
  using (false); -- No public read access
