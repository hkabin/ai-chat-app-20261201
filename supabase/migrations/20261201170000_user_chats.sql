-- Existing shared rows have no owner. Remove them before chats become per-user.

delete from public.messages;
delete from public.ui_state;
delete from public.chats;
delete from public.mcp_servers;

drop policy if exists chats_shared on public.chats;
drop policy if exists messages_shared on public.messages;
drop policy if exists mcp_servers_shared on public.mcp_servers;
drop policy if exists ui_state_shared on public.ui_state;

drop index if exists public.ui_state_active_chat_id_idx;
alter table public.ui_state drop column active_chat_id;

alter table public.chats
  add column user_id uuid not null references auth.users (id) on delete cascade;

drop index if exists public.chats_updated_at_idx;
create index chats_user_id_updated_at_idx on public.chats (user_id, updated_at desc);

alter table public.messages
  add column user_id uuid not null references auth.users (id) on delete cascade;

create index messages_user_id_idx on public.messages (user_id);

create table public.user_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  active_chat_id uuid references public.chats (id) on delete set null
);

create index user_state_active_chat_id_idx on public.user_state (active_chat_id);

alter table public.user_state enable row level security;
alter table public.user_state force row level security;

create policy chats_owner on public.chats
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy messages_owner on public.messages
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.chats
      where chats.id = chat_id
        and chats.user_id = (select auth.uid())
    )
  );

create policy user_state_owner on public.user_state
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      active_chat_id is null
      or exists (
        select 1
        from public.chats
        where chats.id = active_chat_id
          and chats.user_id = (select auth.uid())
      )
    )
  );

create policy mcp_servers_authenticated on public.mcp_servers
  for all to authenticated
  using (true)
  with check (true);

create policy ui_state_authenticated on public.ui_state
  for all to authenticated
  using (true)
  with check (true);

revoke all on public.chats from anon;
revoke all on public.messages from anon;
revoke all on public.mcp_servers from anon;
revoke all on public.ui_state from anon;

grant select, insert, update, delete on public.chats to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
grant select, insert, update, delete on public.mcp_servers to authenticated;
grant select, insert, update, delete on public.ui_state to authenticated;
grant select, insert, update, delete on public.user_state to authenticated;
