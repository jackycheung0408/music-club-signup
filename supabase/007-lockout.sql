-- 管理密碼下限改 4 字；連續猜錯 5 次鎖 15 分鐘。在 006 之後執行。
-- 計數用 sequence：猜錯會 raise 讓交易回滾，sequence 不會跟著回滾。
-- 解鎖：在 SQL Editor 重新執行 set_admin_password。
create sequence public.admin_fails;
create sequence public.admin_locked_until minvalue 0 start 0;
select setval('public.admin_locked_until', 0);
revoke all on sequence public.admin_fails, public.admin_locked_until from public, anon, authenticated;

create or replace function public.set_admin_password(pw text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if length(pw) < 4 then raise exception '密碼至少 4 字'; end if;
  insert into admin_secret (hash) values (crypt(pw, gen_salt('bf', 10)))
    on conflict (id) do update set hash = excluded.hash;
  perform setval('admin_fails', 1, false);
  perform setval('admin_locked_until', 0);
end $$;

create or replace function public.check_admin(pw text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  -- 一次只驗一個，避免同時送大量猜測繞過次數限制
  perform pg_advisory_xact_lock(hashtext('check_admin'));
  if (select last_value from admin_locked_until) > extract(epoch from clock_timestamp()) then
    raise exception '猜錯太多次，請 15 分鐘後再試';
  end if;
  if not exists (select 1 from admin_secret where hash = crypt(pw, hash)) then
    if nextval('admin_fails') >= 5 then
      perform setval('admin_locked_until', extract(epoch from clock_timestamp())::bigint + 900);
      perform setval('admin_fails', 1, false);
    end if;
    perform pg_sleep(1);
    raise exception '密碼錯誤';
  end if;
  perform setval('admin_fails', 1, false);
end $$;
