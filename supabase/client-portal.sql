begin;
create schema if not exists meowsheet_client_private;
revoke all on schema meowsheet_client_private from public, anon, authenticated;

create table if not exists meowsheet_client_private.projects (
  id uuid primary key,
  owner_hash bytea not null references meowsheet_desktop_private.workspace(access_hash) on delete cascade,
  group_id text not null,
  token_hash bytea not null unique,
  studio_hash bytea not null unique,
  active boolean not null default true,
  revision integer not null,
  event_version bigint not null default 0,
  heading text not null,
  origin text not null,
  document jsonb not null,
  unique(owner_hash,group_id)
);
create table if not exists meowsheet_client_private.extras (
  project_id uuid not null references meowsheet_client_private.projects(id) on delete cascade,
  row_id text not null,
  remark text,
  photo text,
  thumbnail text,
  photo_version bigint not null default 0,
  primary key(project_id,row_id)
);
alter table meowsheet_client_private.projects enable row level security;
alter table meowsheet_client_private.extras enable row level security;
revoke all on all tables in schema meowsheet_client_private from public, anon, authenticated;

-- Apply an allowlist again at the database boundary, independently of the desktop API.
create or replace function meowsheet_client_private.public_document(p jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object('company',left(p->>'company',120),'client',left(p->>'client',120),
    'project',left(p->>'project',120),'rows',coalesce((
    select jsonb_agg(jsonb_build_object('id',left(r->>'id',100),'date',left(r->>'date',10),
      'service',left(r->>'service',500),'qty',case when jsonb_typeof(r->'qty')='number' then r->'qty' else '0'::jsonb end,
      'status',case when r->>'status' in ('Paid','Sent') then 'Sent' else coalesce(left(r->>'status',20),'Pending') end,
      'remarks',left(r->>'remarks',2000)) order by ordinal)
    from jsonb_array_elements(p->'rows') with ordinality as rr(r,ordinal)
    where jsonb_typeof(r)='object' and length(r->>'id') between 1 and 100 and r->>'status' is distinct from 'Discarded'
  ),'[]'::jsonb))
$$;
revoke all on function meowsheet_client_private.public_document(jsonb) from public, anon, authenticated;
create or replace function meowsheet_client_private.signal(project_key uuid) returns void
language plpgsql set search_path='' as $$
declare project meowsheet_client_private.projects%rowtype;
begin
  update meowsheet_client_private.projects set event_version=event_version+1 where id=project_key returning * into project;
  if not found then return; end if;
  begin
    perform realtime.send(jsonb_build_object('version',project.event_version),'changed',
      'meowsheet-portal:'||encode(project.token_hash,'hex'),false);
  exception when undefined_function or invalid_schema_name then
    null;
  end;
end $$;
revoke all on function meowsheet_client_private.signal(uuid) from public, anon, authenticated;

create or replace function public.meowsheet_portal_owner(p_access text,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_key bytea;
  project meowsheet_client_private.projects%rowtype;
  entry jsonb;
  group_key text := p_data->>'group';
  revision_now integer;
  submitted_revision integer;
begin
  if p_access is null or p_access !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error','unavailable'); end if;
  owner_key := sha256(decode(p_access,'hex'));
  select w.revision into revision_now from meowsheet_desktop_private.workspace w where w.access_hash=owner_key and w.snapshot is not null;
  if not found then return jsonb_build_object('error','unavailable'); end if;
  if octet_length(p_data::text)>1250000 then return jsonb_build_object('error','too large'); end if;

  if p_action='sync' then
    submitted_revision := (p_data->>'revision')::integer;
    if submitted_revision is null or submitted_revision<1 or submitted_revision>revision_now then return jsonb_build_object('error','stale'); end if;
    for entry in select value from jsonb_array_elements(p_data->'projects') loop
      if entry->>'group' is null then continue; end if;
      if entry->'document'='null'::jsonb then
        update meowsheet_client_private.projects set active=false,revision=submitted_revision
          where owner_hash=owner_key and group_id=entry->>'group' and active and revision<=submitted_revision returning * into project;
      else
        update meowsheet_client_private.projects set document=meowsheet_client_private.public_document(entry->'document'),revision=submitted_revision
          where owner_hash=owner_key and group_id=entry->>'group' and active and revision<=submitted_revision
            and document is distinct from meowsheet_client_private.public_document(entry->'document') returning * into project;
      end if;
      if found then perform meowsheet_client_private.signal(project.id); end if;
    end loop;
    return jsonb_build_object('ok',true);
  end if;

  if length(group_key) not between 1 and 100 or group_key is null then return jsonb_build_object('error','invalid project'); end if;
  select * into project from meowsheet_client_private.projects where owner_hash=owner_key and group_id=group_key for update;
  if p_action='publish' then
    if (p_data->>'revision')::integer is distinct from revision_now then return jsonb_build_object('error','stale'); end if;
    if project.active then
      update meowsheet_client_private.projects set heading=left(p_data->>'heading',40), origin=left(p_data->>'origin',255), revision=revision_now,
        document=meowsheet_client_private.public_document(p_data->'document') where id=project.id returning * into project;
    else
      if project.id is not null then delete from meowsheet_client_private.projects where id=project.id; end if;
      insert into meowsheet_client_private.projects(id,owner_hash,group_id,token_hash,studio_hash,revision,heading,origin,document)
      values ((p_data->>'id')::uuid,owner_key,group_key,decode(p_data->>'hash','hex'),decode(p_data->>'studioHash','hex'),revision_now,
        left(p_data->>'heading',40),left(p_data->>'origin',255),meowsheet_client_private.public_document(p_data->'document')) returning * into project;
    end if;
    perform meowsheet_client_private.signal(project.id);
  elsif p_action='unpublish' then
    update meowsheet_client_private.projects set active=false where id=project.id;
    if found then perform meowsheet_client_private.signal(project.id); end if;
    return jsonb_build_object('active',false);
  elsif p_action='clear_media' then
    update meowsheet_client_private.extras set photo=null,thumbnail=null where project_id=project.id and photo is not null;
    if found then perform meowsheet_client_private.signal(project.id); end if;
  elsif p_action<>'status' then return jsonb_build_object('error','invalid action');
  end if;
  if project.active is distinct from true then return jsonb_build_object('active',false); end if;
  return jsonb_build_object('active',true,'id',project.id,'heading',project.heading,'origin',project.origin);
end $$;

create or replace function public.meowsheet_portal_client(p_token text,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  project meowsheet_client_private.projects%rowtype;
  row_key text := p_data->>'row';
  note text := p_data->>'remark';
  photo_data text;
  editor boolean;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{22}$' then return jsonb_build_object('error','unavailable'); end if;
  select * into project from meowsheet_client_private.projects where
    (token_hash=sha256(convert_to(p_token,'UTF8')) or studio_hash=sha256(convert_to(p_token,'UTF8'))) and active;
  if not found then return jsonb_build_object('error','unavailable'); end if;
  editor := project.studio_hash=sha256(convert_to(p_token,'UTF8'));
  if p_action='read' then
    if p_data->>'version'=project.event_version::text then return jsonb_build_object('unchanged',true); end if;
    return project.document||jsonb_build_object('heading',project.heading,'editor',editor,
      'topic','meowsheet-portal:'||encode(project.token_hash,'hex'),'version',project.event_version,'extras',coalesce((
      select jsonb_object_agg(e.row_id,jsonb_build_object('remark',e.remark,'photo',e.photo is not null,'photoVersion',e.photo_version))
      from meowsheet_client_private.extras e where e.project_id=project.id and exists
      (select 1 from jsonb_array_elements(project.document->'rows') r where r->>'id'=e.row_id)
    ),'{}'::jsonb));
  end if;
  if p_action in ('remark','paste_photo') then
    select * into project from meowsheet_client_private.projects where id=project.id and active for update;
    if not found then return jsonb_build_object('error','unavailable'); end if;
  end if;
  if not exists(select 1 from jsonb_array_elements(project.document->'rows') r where r->>'id'=row_key) then
    return jsonb_build_object('error','unavailable');
  end if;
  if p_action='photo' then
    select case when p_data->>'full'='true' then e.photo else e.thumbnail end into photo_data
      from meowsheet_client_private.extras e where e.project_id=project.id and e.row_id=row_key;
    return jsonb_build_object('photo',photo_data);
  end if;
  if p_action='remark' and note is not null and length(note)<=2000 then
    insert into meowsheet_client_private.extras(project_id,row_id,remark) values(project.id,row_key,note)
    on conflict(project_id,row_id) do update set remark=excluded.remark;
    perform meowsheet_client_private.signal(project.id);
    return jsonb_build_object('ok',true);
  end if;
  if p_action='paste_photo' and editor and length(p_data->>'photo')<=1000000 and length(p_data->>'thumbnail')<=60000
      and (p_data->>'photo') ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
      and (p_data->>'thumbnail') ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' then
    insert into meowsheet_client_private.extras(project_id,row_id,photo,thumbnail)
      values(project.id,row_key,p_data->>'photo',p_data->>'thumbnail')
    on conflict(project_id,row_id) do update set photo=excluded.photo,thumbnail=excluded.thumbnail,
      photo_version=meowsheet_client_private.extras.photo_version+1;
    perform meowsheet_client_private.signal(project.id);
    return jsonb_build_object('ok',true);
  end if;
  return jsonb_build_object('error','invalid action');
end $$;

revoke all on function public.meowsheet_portal_owner(text,text,jsonb) from public, anon, authenticated;
revoke all on function public.meowsheet_portal_client(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.meowsheet_portal_owner(text,text,jsonb) to anon;
grant execute on function public.meowsheet_portal_client(text,text,jsonb) to anon;
notify pgrst,'reload schema';
commit;
