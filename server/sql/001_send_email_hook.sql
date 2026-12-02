-- Supabase Auth "Send Email" hook (Postgres function). Instead of sending,
-- it writes the email into public.email_outbox so /outlook can show it.
create or replace function public.send_email_hook(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := event->'user'->>'email';
  v_token text := event->'email_data'->>'token';
  v_type  text := coalesce(event->'email_data'->>'email_action_type', 'login');
begin
  insert into public.email_outbox (to_email, subject, html, text, kind, meta)
  values (
    v_email,
    'Your ProjX sign-in code: ' || v_token,
    '<p>Hello,</p><p>Your ProjX sign-in code is</p><p style="font-size:28px;font-weight:600;letter-spacing:6px;font-family:monospace">'
      || v_token || '</p><p>It expires in 10 minutes. If you did not ask for it, ignore this email.</p><p>ProjX, Demo University</p>',
    'Your ProjX sign-in code is ' || v_token || '. It expires in 10 minutes.',
    'auth.' || v_type,
    jsonb_build_object('action', v_type)
  );
  return '{}'::jsonb;
end;
$$;

grant execute on function public.send_email_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.send_email_hook(jsonb) from authenticated, anon, public;
grant usage on schema public to supabase_auth_admin;
grant insert on table public.email_outbox to supabase_auth_admin;

-- RLS on: the API uses the service role; deny-all for client keys.
alter table public.institutions enable row level security;
alter table public.users enable row level security;
alter table public.memberships enable row level security;
alter table public.audit_log enable row level security;
alter table public.email_outbox enable row level security;
