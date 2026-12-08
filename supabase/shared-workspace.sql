begin;

create schema if not exists meowsheet_desktop_private;
revoke all on schema meowsheet_desktop_private from public, anon, authenticated;

create table if not exists meowsheet_desktop_private.workspace (
  access_hash bytea primary key,
  revision integer not null default 0 check (revision >= 0),
  snapshot text,
  updated_at timestamptz not null default now()
);

alter table meowsheet_desktop_private.workspace enable row level security;
revoke all on meowsheet_desktop_private.workspace from public, anon, authenticated;

create or replace function public.meowsheet_desktop_workspace(
  p_access text, p_operation text, p_revision integer default null, p_snapshot text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  access_key bytea;
  item meowsheet_desktop_private.workspace%rowtype;
begin
  if p_access is null or p_access !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('error','unavailable');
  end if;
  access_key := sha256(decode(p_access,'hex'));
  if p_operation = 'read' then
    select * into item from meowsheet_desktop_private.workspace where access_hash = access_key;
    if not found then return jsonb_build_object('error','unavailable'); end if;
    if item.snapshot is null then return jsonb_build_object('error','empty'); end if;
    if p_revision = item.revision then
      return jsonb_build_object('version',item.revision,'conditional',true);
    end if;
    return jsonb_build_object('version',item.revision,'snapshot',item.snapshot,'conditional',true);
  end if;
  if p_operation not in ('initialize','write') or p_revision is null or p_revision < 0 or
     p_snapshot is null or octet_length(p_snapshot) not between 40 and 20971520 then
    return jsonb_build_object('error','invalid');
  end if;
  update meowsheet_desktop_private.workspace
    set snapshot = p_snapshot, revision = revision + 1, updated_at = now()
    where access_hash = access_key and revision = p_revision
      and ((p_operation='initialize' and snapshot is null) or (p_operation='write' and snapshot is not null))
    returning * into item;
  if not found then return jsonb_build_object('error','conflict'); end if;
  if p_operation='initialize' then
    return jsonb_build_object('version',item.revision,'snapshot',item.snapshot);
  end if;
  return jsonb_build_object('version',item.revision);
end;
$$;

revoke all on function public.meowsheet_desktop_workspace(text,text,integer,text) from public, anon, authenticated;
grant execute on function public.meowsheet_desktop_workspace(text,text,integer,text) to anon;
notify pgrst, 'reload schema';
commit;
