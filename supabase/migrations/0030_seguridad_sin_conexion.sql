-- Tuval · candado a las tablas que quedaron abiertas (aviso de Supabase rls_disabled_in_public)
-- cambios_sin_conexion (0029) se creó sin RLS. Misma regla que 0005: RLS sin políticas en todas las tablas de "public"
-- y sin permisos para la API pública. La app no usa esa API (se conecta directo a Postgres), así que no le afecta.
-- Toda tabla nueva debe traer su "enable row level security" en la misma migración.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and not rowsecurity loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- Los roles anon/authenticated solo existen en Supabase.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon, authenticated;
    revoke all on all sequences in schema public from anon, authenticated;
  end if;
end $$;
