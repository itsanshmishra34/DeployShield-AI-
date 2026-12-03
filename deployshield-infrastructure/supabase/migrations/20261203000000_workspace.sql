-- Supabase Auth owns identities. Only the two bounded RPCs can access application rows.
create schema if not exists deployshield_private;
revoke all on schema deployshield_private from public, anon, authenticated;
create table deployshield_private.documents (
  path text primary key,
  body jsonb not null check(jsonb_typeof(body)='object')
);
alter table deployshield_private.documents enable row level security;
create index documents_workspace on deployshield_private.documents ((body->>'workspaceId'));
create function deployshield_private.identity_email() returns text
language sql stable security definer set search_path='' as $$
  select lower(email) from auth.users where id=auth.uid() and email_confirmed_at is not null and not coalesce(is_anonymous,false)
$$;
create function deployshield_private.role_in(ws text) returns text
language sql stable set search_path='' as $$
 select body->>'role' from deployshield_private.documents where path='workspaces/'||ws||'/members/'||auth.uid()::text
$$;
create function public.ds_read(target text, listing boolean default false, filters jsonb default '{}'::jsonb)
returns table(path text, body jsonb) language plpgsql stable security definer set search_path='' as $$
declare uid text:=auth.uid()::text; email text:=deployshield_private.identity_email();
begin
 if email is null then raise insufficient_privilege; end if;
 return query
 select d.path,d.body from deployshield_private.documents d
 where (case when listing then starts_with(d.path,target||'/') and strpos(substr(d.path,length(target)+2),'/')=0 else d.path=target end)
 and d.body @> filters
 and case split_part(d.path,'/',1)
 when 'users' then split_part(d.path,'/',2)=uid
 when 'workspaces' then deployshield_private.role_in(split_part(d.path,'/',2)) is not null
 when 'workspaceMemberships' then d.body->>'uid'=uid
 when 'workspaceInvitations' then d.body->>'email'=email or d.body->>'invitedBy'=uid or deployshield_private.role_in(d.body->>'workspaceId') in ('admin','owner')
 else false end order by d.path;
end $$;

create function public.ds_write(operations jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
 uid text:=auth.uid()::text; email text:=deployshield_private.identity_email();
 op jsonb; p text[]; key text; kind text; v jsonb; old jsonb; role text; ws text;
 id text; inv jsonb; owner_id text; ok boolean; deleting boolean; col text;
begin
 if email is null then raise insufficient_privilege; end if;
 if jsonb_typeof(operations)<>'array' or jsonb_array_length(operations)>500 or octet_length(operations::text)>524288 then raise exception 'Invalid batch'; end if;
 -- Serialize membership and invitation changes through the same transaction boundary.
 perform pg_advisory_xact_lock(67109842);
 for op in select value from jsonb_array_elements(operations) loop
  key:=op->>'path'; kind:=op->>'kind'; p:=string_to_array(key,'/'); deleting:=kind='delete';
  if kind not in ('set','update','delete') or key !~ '^[a-zA-Z0-9_-]{1,160}(/[a-zA-Z0-9_-]{1,160}){1,3}$' then raise exception 'Invalid operation'; end if;
  select body into old from deployshield_private.documents where path=key;
  if kind='update' and old is null then raise exception 'Record unavailable'; end if;
  if kind='set' and old is not null then raise exception 'Record already exists'; end if;
  v:=coalesce(old,'{}')||coalesce(op->'data','{}');
  ws:=case when p[1]='workspaces' then p[2] else v->>'workspaceId' end;
  role:=deployshield_private.role_in(ws);
  select body->>'ownerId' into owner_id from deployshield_private.documents where path='workspaces/'||ws;
  ok:=false; col:=p[1]; id:=p[array_length(p,1)];
  if col='users' then
   ok:=p[2]=uid and (array_length(p,1)=2 or (p[3]='private' and p[4]='info')) and v->>'uid'=uid;
   if op->'data' ? 'termsVersion' then v:=v||jsonb_build_object('termsAcceptedAt',now()); end if;
  elsif col='workspaces' and array_length(p,1)=2 then
   ok:=v->>'id'=ws and case when old is null then v->>'ownerId'=uid
    when deleting then owner_id=uid
    else role in ('owner','admin') and v->>'ownerId'=owner_id end;
   if ok and deleting then
    delete from deployshield_private.documents d where starts_with(d.path,key||'/') or
     (split_part(d.path,'/',1) in ('workspaceMemberships','workspaceInvitations') and d.body->>'workspaceId'=ws);
   end if;
  elsif col='workspaces' and array_length(p,1)=4 then
   if p[3]='members' then
    if old is null and id=uid and v ? 'invitationId' then
     select body into inv from deployshield_private.documents where path='workspaceInvitations/'||(v->>'invitationId');
    else inv:=null; end if;
    ok:=v->>'workspaceId'=ws and v->>'uid'=id and owner_id is not null and case
     when deleting then id<>owner_id and (id=uid or role='owner' or (role='admin' and old->>'role' not in ('admin','owner')))
     when old is null then (id=owner_id and id=uid and v->>'role'='owner') or
      (v->>'role' in ('admin','developer','security_auditor','viewer') and
        (role='owner' or (role='admin' and v->>'role'<>'admin') or
        (id=uid and v->>'email'=email and inv->>'email'=email and inv->>'workspaceId'=ws and inv->>'role'=v->>'role' and inv->>'status'='pending')))
     else id<>owner_id and v->>'role' in ('admin','developer','security_auditor','viewer') and
       (role='owner' or (role='admin' and old->>'role' not in ('admin','owner') and v->>'role'<>'admin')) end;
    if ok and inv is not null and old is null then
     update deployshield_private.documents set body=body||jsonb_build_object('status','accepted','updatedAt',now()) where path='workspaceInvitations/'||(v->>'invitationId');
    end if;
   elsif p[3]='projects' then
    ok:=owner_id is not null and v->>'workspaceId'=ws and v->>'id'=id and role in ('admin','owner','developer') and (not deleting or role in ('admin','owner'))
       and (old is not null or v->>'createdBy'=uid);
   elsif p[3]='auditLogs' then
    ok:=role is not null and kind='set' and v->>'workspaceId'=ws and v->>'actorUid'=uid and v->>'id'=id;
   elsif p[3]='integrations' then
    ok:=role in ('owner','admin') and v->>'workspaceId'=ws and v->>'id'=id;
   elsif p[3]='notifications' then
    ok:=role is not null and v->>'workspaceId'=ws and v->>'id'=id and
      (case when deleting then role in ('owner','admin') when old is null then v->>'actorUid'=uid else (v-'read'-'updatedAt')=(old-'read'-'updatedAt') end);
   end if;
  elsif col='workspaceInvitations' and array_length(p,1)=2 then
   ok:=v->>'id'=id and case when old is null then role in ('owner','admin') and v->>'invitedBy'=uid and v->>'status'='pending' and v->>'role' in ('viewer','developer','security_auditor','admin') and (v->>'role'<>'admin' or role='owner')
    when deleting then role in ('owner','admin')
    else (v-'status'-'updatedAt')=(old-'status'-'updatedAt') and
      ((v->>'status'='revoked' and old->>'status'='pending' and role in ('owner','admin')) or
       (v->>'status'='accepted' and old->>'status'='accepted' and v->>'email'=email and role=v->>'role')) end;
  elsif col='workspaceMemberships' and array_length(p,1)=2 then
   ok:=id=((v->>'uid')||'_'||ws) and ((deleting and (uid=v->>'uid' or role in ('owner','admin'))) or
    ((uid=v->>'uid' or role in ('owner','admin')) and exists(select 1 from deployshield_private.documents m where
     m.path='workspaces/'||ws||'/members/'||(v->>'uid') and m.body->>'role'=v->>'role')));
  end if;
  -- A workspace deletion cascades to its owner/index before legacy cleanup operations.
  if deleting and old is null then continue; end if;
  if ok is not true then raise insufficient_privilege; end if;
  if deleting then delete from deployshield_private.documents where path=key;
  else
   v:=v||jsonb_build_object('updatedAt',now(),'createdAt',coalesce(old->'createdAt',to_jsonb(now())));
   insert into deployshield_private.documents(path,body) values(key,v) on conflict(path) do update set body=excluded.body;
  end if;
 end loop;
end $$;
revoke all on function public.ds_read(text,boolean,jsonb), public.ds_write(jsonb) from public, anon;
grant execute on function public.ds_read(text,boolean,jsonb), public.ds_write(jsonb) to authenticated;

create function public.ds_delete_self() returns void language plpgsql security definer set search_path='' as $$
declare uid text:=auth.uid()::text; amr_time bigint;
begin
 if deployshield_private.identity_email() is null then raise insufficient_privilege; end if;
 select max((v->>'timestamp')::bigint) into amr_time from jsonb_array_elements(auth.jwt()->'amr') v;
 if amr_time is null or amr_time<extract(epoch from now())-300 then raise exception 'Sign in again before deleting the account'; end if;
 perform pg_advisory_xact_lock(67109842);
 if exists(select 1 from deployshield_private.documents where split_part(path,'/',1)='workspaces' and body->>'ownerId'=uid)
 then raise exception 'Remove owned workspaces before deleting the account'; end if;
 delete from deployshield_private.documents where starts_with(path,'users/'||uid||'/') or path='users/'||uid or
 (split_part(path,'/',1)='workspaceMemberships' and body->>'uid'=uid) or
 (split_part(path,'/',1)='workspaces' and split_part(path,'/',3)='members' and split_part(path,'/',4)=uid);
 delete from auth.users where id=auth.uid();
end $$;
revoke all on function public.ds_delete_self() from public, anon;
grant execute on function public.ds_delete_self() to authenticated;
