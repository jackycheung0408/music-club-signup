-- 免登入版：在 schema.sql 之後執行。幹部在 Supabase Table Editor 管理報名（取消、勾已繳費、看工號與尾號）。
drop policy read on public.settings;
drop policy read on public.courses;
drop policy read on public.teachers;
drop policy read on public.registrations;
drop policy signup on public.registrations;
drop policy cancel on public.registrations;
drop policy mark_paid on public.registrations;

alter table public.registrations alter column user_id drop not null;
alter table public.registrations add constraint short_fields check (
  length(unit) between 1 and 30 and length(name_en) between 1 and 40
  and length(name_zh) <= 40 and length(emp_no) <= 20
  and length(email) <= 100 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');
create unique index one_per_person on public.registrations (course_id, email);

create or replace function public.guard_registration() returns trigger
language plpgsql security definer set search_path = public as $$
declare c courses;
begin
  select * into c from courses where id = new.course_id for update;
  if not c.is_open then raise exception '這堂課已截止報名'; end if;
  if (select count(*) from registrations where course_id = c.id) >= c.max_people then
    raise exception '名額已滿';
  end if;
  new.user_id := null;
  new.email := lower(trim(new.email));
  new.paid := false;
  new.created_at := now();
  return new;
end $$;

-- 公開名單只有單位和英文名；Email、工號、尾號、繳費狀態不公開
create view public.public_regs as
  select id, course_id, unit, name_en from public.registrations;

create policy read on public.settings for select to anon, authenticated using (true);
create policy read on public.courses for select to anon, authenticated using (true);
create policy read on public.teachers for select to anon, authenticated using (true);
create policy signup on public.registrations for insert to anon, authenticated with check (true);

revoke all on public.settings, public.courses, public.teachers, public.registrations, public.public_regs,
  public.admins, public.allowed_emails from public, anon, authenticated;
grant select on public.settings, public.courses, public.teachers, public.public_regs to anon, authenticated;
grant insert (course_id, email, unit, emp_no, name_zh, name_en, pay_method, bank_tail) on public.registrations to anon, authenticated;
