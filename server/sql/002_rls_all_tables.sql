-- Deny-all RLS on every public table (the API uses the service role and
-- enforces RBAC itself). Safe to re-run after each migration.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> '_prisma_migrations' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;
