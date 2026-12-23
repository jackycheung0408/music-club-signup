-- 截止日、自助取消、共用密碼管理頁。在 002 之後執行。
-- 管理密碼由幹部自己在 SQL Editor 設定（至少 12 字）：select public.set_admin_password('你的密碼');
create extension if not exists pgcrypto with schema extensions;

alter table public.courses add column deadline date not null default date '2027-01-08';

create table public.admin_secret (id boolean primary key default true check (id), hash text not null);
alter table public.admin_secret enable row level security;
revoke all on public.admin_secret from public, anon, authenticated;

create function public.set_admin_password(pw text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if length(pw) < 12 then raise exception '密碼至少 12 字'; end if;
  insert into admin_secret (hash) values (crypt(pw, gen_salt('bf', 10)))
    on conflict (id) do update set hash = excluded.hash;
end $$;

create function public.check_admin(pw text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from admin_secret where hash = crypt(pw, hash)) then
    perform pg_sleep(1);
    raise exception '密碼錯誤';
  end if;
end $$;

create or replace function public.guard_registration() returns trigger
language plpgsql security definer set search_path = public as $$
declare c courses;
begin
  select * into c from courses where id = new.course_id for update;
  if not c.is_open or (now() at time zone 'Asia/Taipei')::date > c.deadline then
    raise exception '這堂課已截止報名';
  end if;
  if (select count(*) from registrations where course_id = c.id) >= c.max_people then
    raise exception '名額已滿';
  end if;
  new.user_id := null;
  new.email := lower(trim(new.email));
  new.paid := false;
  new.created_at := now();
  return new;
end $$;

create function public.cancel_registration(course bigint, mail text) returns void
language plpgsql security definer set search_path = public as $$
declare r registrations;
begin
  select * into r from registrations where course_id = course and email = lower(trim(mail)) for update;
  if not found then raise exception '這堂課沒有這個 Email 的報名'; end if;
  if r.paid then raise exception '已繳費的報名請找幹部取消'; end if;
  delete from registrations where id = r.id;
end $$;

create function public.admin_list(pw text) returns setof public.registrations
language plpgsql security definer set search_path = public as $$
begin
  perform check_admin(pw);
  return query select * from registrations order by course_id, created_at;
end $$;

create function public.admin_set_paid(pw text, reg bigint, value boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform check_admin(pw);
  update registrations set paid = value where id = reg;
end $$;

create function public.admin_delete(pw text, reg bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform check_admin(pw);
  delete from registrations where id = reg;
end $$;

-- c.id 空白代表新增
create function public.admin_save_course(pw text, c jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r courses := jsonb_populate_record(null::courses, c);
begin
  perform check_admin(pw);
  if r.min_people < 1 or r.max_people < r.min_people then raise exception '人數設定不正確'; end if;
  if r.id is null then
    insert into courses (quarter,name,location,class_time,teacher,dates,min_people,max_people,price,description,is_open,sort,deadline)
    values (r.quarter,r.name,r.location,r.class_time,r.teacher,r.dates,r.min_people,r.max_people,r.price,
      coalesce(r.description,''),coalesce(r.is_open,true),coalesce(r.sort,(select count(*) from courses)),r.deadline);
  else
    update courses set quarter=r.quarter, name=r.name, location=r.location, class_time=r.class_time, teacher=r.teacher,
      dates=r.dates, min_people=r.min_people, max_people=r.max_people, price=r.price,
      description=coalesce(r.description,''), is_open=r.is_open, deadline=r.deadline where id = r.id;
  end if;
  if coalesce(c->>'bio','') <> '' then
    insert into teachers (name,bio) values (r.teacher, c->>'bio') on conflict (name) do update set bio = excluded.bio;
  end if;
end $$;

revoke execute on function public.set_admin_password(text), public.check_admin(text), public.cancel_registration(bigint,text),
  public.admin_list(text), public.admin_set_paid(text,bigint,boolean), public.admin_delete(text,bigint),
  public.admin_save_course(text,jsonb) from public, anon, authenticated;
grant execute on function public.cancel_registration(bigint,text), public.admin_list(text),
  public.admin_set_paid(text,bigint,boolean), public.admin_delete(text,bigint), public.admin_save_course(text,jsonb)
  to anon, authenticated;
