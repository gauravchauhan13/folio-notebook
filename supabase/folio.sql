-- Apply once in a dedicated Supabase project using the SQL editor.
begin;
insert into storage.buckets(id,name,public) values ('folio-private','folio-private',false);
create policy folio_read on storage.objects for select to authenticated
  using (bucket_id='folio-private' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy folio_create on storage.objects for insert to authenticated
  with check (bucket_id='folio-private' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy folio_remove on storage.objects for delete to authenticated
  using (bucket_id='folio-private' and (storage.foldername(name))[1]=(select auth.uid())::text);

create table public.folio_rooms(
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check(char_length(title) between 1 and 120),
  content text not null check(char_length(content)<=500000),
  created_at timestamptz default now() not null
);
create table public.folio_members(
  room uuid references public.folio_rooms on delete cascade,
  member uuid references auth.users on delete cascade,
  primary key(room,member)
);
create table public.folio_posts(
  id bigint generated always as identity primary key,
  author uuid not null default auth.uid() references auth.users on delete cascade,
  room uuid not null references public.folio_rooms on delete cascade,
  message text not null check(char_length(trim(message)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index folio_posts_by_room on public.folio_posts(room,id);
alter table public.folio_rooms enable row level security;
alter table public.folio_members enable row level security;
alter table public.folio_posts enable row level security;
revoke all on public.folio_rooms,public.folio_members,public.folio_posts from public,anon,authenticated;
grant select,delete on public.folio_rooms to authenticated;
grant insert(title,content) on public.folio_rooms to authenticated;
grant select,delete on public.folio_members to authenticated;
grant select on public.folio_posts to authenticated;
grant insert(room,message) on public.folio_posts to authenticated;
create policy membership on public.folio_members for select to authenticated using(member=(select auth.uid()));
create policy leave_room on public.folio_members for delete to authenticated using(member=(select auth.uid()));
create policy visible_rooms on public.folio_rooms for select to authenticated using(
  owner=(select auth.uid()) or exists(select from public.folio_members where room=id and member=(select auth.uid()))
);
create policy new_room on public.folio_rooms for insert to authenticated with check(owner=(select auth.uid()));
create policy close_room on public.folio_rooms for delete to authenticated using(owner=(select auth.uid()));
create policy read_discussion on public.folio_posts for select to authenticated using(
  exists(select from public.folio_rooms where id=folio_posts.room)
);
create policy post_message on public.folio_posts for insert to authenticated with check(
  author=(select auth.uid()) and exists(select from public.folio_rooms where id=folio_posts.room)
);
-- A room UUID is a private invitation. Joining requires an authenticated user.
create function public.folio_join(invite uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.folio_members(room,member) values(invite,auth.uid()) on conflict do nothing;
$$;
revoke execute on function public.folio_join(uuid) from public,anon;
grant execute on function public.folio_join(uuid) to authenticated;
commit;
