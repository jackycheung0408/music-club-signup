-- 在 Supabase SQL Editor 執行一次。之後依序跑 courses.sql、private.sql。
create table public.allowed_emails (email text primary key);   -- 公司網域以外的人（畢業生）
create table public.admins (email text primary key);           -- 幹部
create table public.settings (key text primary key, value text not null);  -- 繳費資訊

create table public.courses (
  id bigint generated always as identity primary key,
  quarter text not null,
  name text not null,
  location text not null,
  class_time text not null,
  teacher text not null,
  dates text not null,
  min_people int not null,
  max_people int not null,
  price text not null,
  description text not null default '',
  is_open boolean not null default true,
  sort int not null default 0,
  unique (quarter, name)
);

create table public.teachers (name text primary key, bio text not null);

create table public.registrations (
  id bigint generated always as identity primary key,
  course_id bigint not null references public.courses on delete cascade,
  user_id uuid not null,
  email text not null,
  unit text not null,
  emp_no text not null default '',
  name_zh text not null default '',
  name_en text not null,
  pay_method text not null check (pay_method in ('銀行轉帳','LINE Pay','現金')),
  bank_tail text not null default '' check (bank_tail ~ '^[0-9]{0,6}$'),
  paid boolean not null default false,
  created_at timestamptz not null default now(),
  unique (course_id, user_id)
);

create function public.my_email() returns text language sql stable as
$$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

-- 只認 Google 登入：公司網域，或白名單
create function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'provider', '') = 'google'
     and (my_email() like '%@91app.com'
          or exists (select 1 from allowed_emails a where lower(a.email) = my_email()))
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select is_member() and exists (select 1 from admins a where lower(a.email) = my_email())
$$;

-- 強制本人身分、未繳費；鎖住課程列避免超收
create function public.guard_registration() returns trigger
language plpgsql security definer set search_path = public as $$
declare c courses;
begin
  select * into c from courses where id = new.course_id for update;
  if not c.is_open then raise exception '這堂課已截止報名'; end if;
  if (select count(*) from registrations where course_id = c.id) >= c.max_people then
    raise exception '名額已滿';
  end if;
  new.user_id := auth.uid();
  new.email := my_email();
  new.paid := false;
  new.created_at := now();
  return new;
end $$;
create trigger guard before insert on public.registrations
  for each row execute function public.guard_registration();

alter table public.allowed_emails enable row level security;
alter table public.admins enable row level security;
alter table public.settings enable row level security;
alter table public.courses enable row level security;
alter table public.teachers enable row level security;
alter table public.registrations enable row level security;

create policy read on public.settings for select to authenticated using (is_member());
create policy read on public.courses for select to authenticated using (is_member());
create policy read on public.teachers for select to authenticated using (is_member());
create policy read on public.registrations for select to authenticated using (is_member());
create policy signup on public.registrations for insert to authenticated with check (is_member());
create policy cancel on public.registrations for delete to authenticated
  using (is_admin() or (is_member() and user_id = auth.uid() and not paid));
create policy mark_paid on public.registrations for update to authenticated
  using (is_admin()) with check (is_admin());

grant select on public.settings, public.courses, public.teachers, public.registrations to authenticated;
grant insert, delete, update on public.registrations to authenticated;
