revoke all on table public.user_state from anon;

revoke truncate, references, trigger on table public.chats from authenticated;
revoke truncate, references, trigger on table public.messages from authenticated;
revoke truncate, references, trigger on table public.mcp_servers from authenticated;
revoke truncate, references, trigger on table public.ui_state from authenticated;
revoke truncate, references, trigger on table public.user_state from authenticated;
