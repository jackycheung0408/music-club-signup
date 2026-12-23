-- 許願池：任何人可許願和 +1，幹部可在管理頁刪除。在 004 之後執行。
create table public.wishes (
  id bigint generated always as identity primary key,
  wish text not null check (length(trim(wish)) between 2 and 100),
  nickname text not null default '' check (length(nickname) <= 20),
  votes int not null default 1,
  created_at timestamptz not null default now()
);
alter table public.wishes enable row level security;
create policy read on public.wishes for select to anon, authenticated using (true);
create policy wish on public.wishes for insert to anon, authenticated with check (true);
revoke all on public.wishes from public, anon, authenticated;
grant select on public.wishes to anon, authenticated;
grant insert (wish, nickname) on public.wishes to anon, authenticated;

-- 免登入，用總量上限擋灌水
create function public.guard_wish() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from wishes where created_at > now() - interval '1 day') >= 30 then
    raise exception '今天的願望太多了，明天再來';
  end if;
  new.votes := 1;
  new.created_at := now();
  return new;
end $$;
create trigger guard_wish before insert on public.wishes for each row execute function public.guard_wish();

create function public.plus_wish(wish_id bigint) returns void
language sql security definer set search_path = public as $$
  update wishes set votes = votes + 1 where id = wish_id
$$;

create function public.admin_delete_wish(pw text, wish_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform check_admin(pw);
  delete from wishes where id = wish_id;
end $$;

revoke execute on function public.guard_wish(), public.plus_wish(bigint), public.admin_delete_wish(text,bigint) from public, anon, authenticated;
grant execute on function public.plus_wish(bigint), public.admin_delete_wish(text,bigint) to anon, authenticated;
