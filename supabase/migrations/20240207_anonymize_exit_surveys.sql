-- Remove user_email to ensure full anonymity for exit surveys
alter table exit_surveys drop column user_email;
