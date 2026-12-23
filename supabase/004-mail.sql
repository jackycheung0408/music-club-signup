-- 寄信：資料庫排好信件，Google Apps Script（mail/Code.gs）每分鐘取走寄出。在 003 之後執行。
create table public.mail_secret (id boolean primary key default true check (id), hash text not null);
create table public.mail_outbox (
  id bigint generated always as identity primary key,
  to_email text not null, subject text not null, body text not null,
  dedupe text unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  sent_at timestamptz
);
alter table public.mail_secret enable row level security;
alter table public.mail_outbox enable row level security;
revoke all on public.mail_secret, public.mail_outbox from public, anon, authenticated;

create function public.set_mail_key(k text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if length(k) < 24 then raise exception '金鑰至少 24 字'; end if;
  insert into mail_secret (hash) values (crypt(k, gen_salt('bf', 8)))
    on conflict (id) do update set hash = excluded.hash;
end $$;

-- 費用字串「3 人 NT$1,500／4 人 NT$1,200」中，人數 n 適用的金額；未達最低級距回傳第一級（最高價）
create function public.price_at(price text, n int) returns int
language sql immutable as $$
  with t as (select m[1]::int as people, replace(m[2], ',', '')::int as amount
             from regexp_matches(price, '(\d+)\s*人\s*NT\$\s*([\d,]+)', 'g') m)
  select coalesce((select amount from t where people <= n order by people desc limit 1),
                  (select amount from t order by people limit 1))
$$;

create function public.pay_text() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(string_agg(key || '：' || value, E'\n' order by key), '') from settings where key <> '備註'
$$;

create function public.mail_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
declare c courses; amount int;
begin
  select * into c from courses where id = new.course_id;
  amount := price_at(c.price, 0);
  insert into mail_outbox (to_email, subject, body) values (new.email, '【樂研社】' || c.name || ' 報名成功',
    format(E'你已報名 %s %s。\n\n上課日期：%s\n時間：%s\n地點：%s\n\n應付金額：%s\n請在 %s 前完成付款，逾期由幹部刪除報名。\n%s\n\n這是報名時的最高價。截止後若人數達到優惠級距，幹部會退差額。\n如果不是你本人報名，請回信告訴幹部。\n%s',
      c.quarter, c.name, c.dates, c.class_time, c.location,
      coalesce('NT$' || amount, c.price), to_char(c.deadline, 'FMMM/FMDD'), pay_text(),
      'https://jackycheung0408.github.io/music-club-signup/'));
  return null;
end $$;
create trigger mail_on_signup after insert on public.registrations for each row execute function public.mail_on_signup();

-- 截止後由幹部按鈕寄出；同一筆報名只會寄一次
create function public.admin_notify(pw text, course bigint) returns int
language plpgsql security definer set search_path = public as $$
declare c courses; n int; top int; final int; sent int;
begin
  perform check_admin(pw);
  select * into c from courses where id = course;
  if (now() at time zone 'Asia/Taipei')::date <= c.deadline then raise exception '截止日過後才能寄通知'; end if;
  select count(*) into n from registrations where course_id = course;
  top := price_at(c.price, 0); final := price_at(c.price, n);
  insert into mail_outbox (to_email, subject, body, dedupe)
  select r.email,
    '【樂研社】' || c.name || case when n >= c.min_people then ' 確定開班' else ' 本季未開班' end,
    case when n >= c.min_people then
      format(E'%s 確定開班，共 %s 人。\n上課日期：%s\n時間：%s\n地點：%s\n\n每人費用：%s\n%s',
        c.name, n, c.dates, c.class_time, c.location, coalesce('NT$' || final, c.price),
        case when r.paid and top > final then '你已繳費，幹部會退你 NT$' || (top - final) || '。'
             when r.paid then '你已繳費。' else E'你還沒繳費，請盡快付款。\n' || pay_text() end)
    else
      format(E'%s 未達開班人數（%s / %s 人），本季不開班。\n%s',
        c.name, n, c.min_people, case when r.paid then '你已繳費，幹部會全額退款。' else '你不需要付款。' end)
    end,
    'notice:' || r.id
  from registrations r where r.course_id = course
  on conflict (dedupe) do nothing;
  get diagnostics sent = row_count;
  return sent;
end $$;

-- 上課前一天中午後排提醒（只限達開班人數的班）
create function public.queue_reminders(at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare local_at timestamp := at at time zone 'Asia/Taipei'; tomorrow date := local_at::date + 1;
begin
  if extract(hour from local_at) < 12 then return; end if;
  insert into mail_outbox (to_email, subject, body, dedupe, expires_at)
  select r.email, '【樂研社】明天上課：' || c.name,
    format(E'明天（%s）有 %s。\n時間：%s\n地點：%s', to_char(tomorrow, 'FMMM/FMDD'), c.name, c.class_time, c.location),
    'remind:' || r.id || ':' || tomorrow,
    (tomorrow + time '19:00') at time zone 'Asia/Taipei'
  from courses c join registrations r on r.course_id = c.id
  where (select count(*) from registrations x where x.course_id = c.id) >= c.min_people
    and exists (select 1 from regexp_matches(c.dates, '(\d{1,2})/(\d{1,2})', 'g') d
                where d[1]::int = extract(month from tomorrow) and d[2]::int = extract(day from tomorrow))
    and left(c.quarter, 4) = extract(year from tomorrow)::text
  on conflict (dedupe) do nothing;
end $$;

create function public.check_mail_key(k text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from mail_secret where hash = crypt(k, hash)) then
    perform pg_sleep(1);
    raise exception '金鑰錯誤';
  end if;
end $$;

-- 取走待寄信件。上限（台北時間每天）：同一 Email 5 封、全站 80 封，超過的留到隔天
create function public.mail_take(k text) returns table (id bigint, to_email text, subject text, body text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei';
begin
  perform check_mail_key(k);
  perform pg_advisory_xact_lock(1);
  perform queue_reminders(now());
  return query
  with today as (select to_email, count(*) as n from mail_outbox where sent_at >= day_start group by to_email),
  pending as (
    select o.id, row_number() over (partition by o.to_email order by o.id) + coalesce(t.n, 0) as nth
    from mail_outbox o left join today t using (to_email)
    where o.sent_at is null and (o.expires_at is null or o.expires_at > now())),
  pick as (select p.id from pending p where p.nth <= 5 order by p.id
           limit greatest(0, least(20, 80 - (select coalesce(sum(n), 0) from today))))
  update mail_outbox o set sent_at = now() from pick where o.id = pick.id
  returning o.id, o.to_email, o.subject, o.body;
end $$;

-- 寄送失敗時放回佇列
create function public.mail_retry(k text, mail bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform check_mail_key(k);
  update mail_outbox set sent_at = null where id = mail;
end $$;

revoke execute on function public.set_mail_key(text), public.check_mail_key(text), public.pay_text(), public.queue_reminders(timestamptz),
  public.mail_on_signup(), public.admin_notify(text,bigint), public.mail_take(text), public.mail_retry(text,bigint)
  from public, anon, authenticated;
grant execute on function public.admin_notify(text,bigint), public.mail_take(text), public.mail_retry(text,bigint) to anon, authenticated;
