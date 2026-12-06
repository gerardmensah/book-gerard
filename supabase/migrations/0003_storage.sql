-- Private storage bucket for driver documents (Supabase only; skipped on plain Postgres).
-- Files are written and read by the app server with the service role, never straight from the browser.
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('driver-documents', 'driver-documents', false, 8388608)
    on conflict (id) do nothing;
  end if;
end $$;
