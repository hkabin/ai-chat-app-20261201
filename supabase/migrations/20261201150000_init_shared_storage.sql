-- Shared workspace: every visitor with the publishable key can read and write these tables.
-- Cloudflare credential values are not stored here.

create table public.chats (
  id uuid primary key,
  title text not null,
  summarized boolean not null default false,
  created_at timestamptz not null,
  updated_at timestamptz not null
);

create index chats_updated_at_idx on public.chats (updated_at desc);

create table public.messages (
  id uuid primary key,
  chat_id uuid not null references public.chats (id) on delete cascade,
  position integer not null check (position >= 0),
  role text not null check (role in ('user', 'assistant', 'mcp')),
  content text not null,
  status text not null check (status in ('complete', 'streaming', 'error', 'cancelled')),
  error_message text,
  server_name text,
  tool jsonb,
  unique (chat_id, position)
);

create index messages_chat_id_idx on public.messages (chat_id);

create table public.mcp_servers (
  id uuid primary key,
  name text not null,
  transport text not null check (transport in ('stdio', 'http')),
  command text not null default '',
  args text[] not null default '{}'::text[],
  url text not null default '',
  env_keys text[] not null default '{}'::text[],
  header_keys text[] not null default '{}'::text[],
  connected boolean not null default false
);

create table public.ui_state (
  id smallint primary key default 1,
  active_chat_id uuid references public.chats (id) on delete set null,
  selected_server_id uuid references public.mcp_servers (id) on delete set null,
  constraint ui_state_singleton check (id = 1)
);

create index ui_state_active_chat_id_idx on public.ui_state (active_chat_id);
create index ui_state_selected_server_id_idx on public.ui_state (selected_server_id);

alter table public.chats enable row level security;
alter table public.messages enable row level security;
alter table public.mcp_servers enable row level security;
alter table public.ui_state enable row level security;

alter table public.chats force row level security;
alter table public.messages force row level security;
alter table public.mcp_servers force row level security;
alter table public.ui_state force row level security;

create policy chats_shared on public.chats
  for all to anon, authenticated
  using (true)
  with check (true);

create policy messages_shared on public.messages
  for all to anon, authenticated
  using (true)
  with check (true);

create policy mcp_servers_shared on public.mcp_servers
  for all to anon, authenticated
  using (true)
  with check (true);

create policy ui_state_shared on public.ui_state
  for all to anon, authenticated
  using (true)
  with check (true);

grant select, insert, update, delete on public.chats to anon, authenticated;
grant select, insert, update, delete on public.messages to anon, authenticated;
grant select, insert, update, delete on public.mcp_servers to anon, authenticated;
grant select, insert, update, delete on public.ui_state to anon, authenticated;
