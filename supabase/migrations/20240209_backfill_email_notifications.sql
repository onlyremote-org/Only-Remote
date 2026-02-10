-- Backfill email_notifications for existing users
-- Set to true for any user where it is generic NULL
-- This ensures old users (created before the column existed) receive emails by default.

update profiles
set email_notifications = true
where email_notifications is null;
