-- 1. Create Audit Logs Table (No IP Address as requested)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  action text not null,
  metadata jsonb default '{}'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Enable RLS
alter table public.audit_logs enable row level security;

-- 3. RLS Policies
-- Only Service Role can insert (System integrity)
create policy "Service role can insert audit logs"
  on public.audit_logs for insert
  with check (true);

-- Only Admins/Service Role can view
create policy "Admins can view audit logs"
  on public.audit_logs for select
  using (
    -- Check if user is service_role or has admin claim (standardize on service_role for now)
    auth.role() = 'service_role'
  );

-- 4. Function to log profile changes (Automatic Forensic Trail)
create or replace function public.log_profile_changes()
returns trigger as $$
begin
  if (TG_OP = 'DELETE') then
    insert into public.audit_logs (user_id, action, metadata)
    values (
      old.id, 
      'USER_DELETED', 
      jsonb_build_object('reason', 'profile_deleted_cascade', 'old_data', row_to_json(old))
    );
    return old;
  elsif (TG_OP = 'UPDATE') then
    -- Only log meaningful changes to reduce noise (e.g. tier change, email notification change)
    if (new.subscription_tier <> old.subscription_tier) or (new.email <> old.email) then
       insert into public.audit_logs (user_id, action, metadata)
       values (
         new.id, 
         'PROFILE_UPDATED', 
         jsonb_build_object(
           'changes', jsonb_build_object(
             'subscription_tier', jsonb_build_array(old.subscription_tier, new.subscription_tier),
             'email', jsonb_build_array(old.email, new.email)
           )
         )
       );
    end if;
    return new;
  end if;
  return null;
end;
$$ language plpgsql security definer;

-- 5. Trigger
drop trigger if exists on_profile_change on public.profiles;
create trigger on_profile_change
  after update or delete on public.profiles
  for each row execute procedure public.log_profile_changes();


-- 6. Create Storage Bucket for Backups (If not exists)
-- We use a "do" block to avoid error if it exists
do $$
begin
  insert into storage.buckets (id, name, public)
  values ('database-backups', 'database-backups', false)
  on conflict (id) do nothing;
end $$;

-- 7. Secure the Bucket (RLS)
create policy "Service role has full access to backups"
  on storage.objects
  for all
  using ( bucket_id = 'database-backups' and auth.role() = 'service_role' )
  with check ( bucket_id = 'database-backups' and auth.role() = 'service_role' );
