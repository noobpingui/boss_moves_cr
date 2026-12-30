-- Keeps `updated_at` correct on every UPDATE, whoever runs it (app code, a script, psql).
-- Attached to each table by a trigger in the migration that creates the table.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Not meant to be called directly. Functions in `public` can be exposed over the Data API,
-- so nobody but the owner gets EXECUTE. Triggers keep working: Postgres checks EXECUTE
-- when a trigger is created, not each time it fires.
revoke all on function public.set_updated_at() from public, anon, authenticated;
