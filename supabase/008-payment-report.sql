-- 必填欄位、社員回報付款、寄報名狀態。在 007 之後執行。
alter table public.registrations add column paid_on date, add column reported_at timestamptz;

create function public.require_names() returns trigger
language plpgsql as $$
begin
  if trim(coalesce(new.name_zh, '')) = '' then raise exception '請填中文姓名'; end if;
  if new.unit <> '畢業生' and trim(coalesce(new.emp_no, '')) = '' then raise exception '請填工號'; end if;
  return new;
end $$;
create trigger require_names before insert on public.registrations for each row execute function public.require_names();

-- 回報只標記「待核對」，是否已繳費仍由幹部勾選
create function public.report_payment(mail text, paid_date date, tail text) returns int
language plpgsql security definer set search_path = public as $$
declare who text := lower(trim(mail)); n int;
begin
  if paid_date is null or paid_date > (now() at time zone 'Asia/Taipei')::date then raise exception '付款日期不正確'; end if;
  if coalesce(tail, '') !~ '^([0-9]{5})?$' then raise exception '末五碼要是 5 位數字'; end if;
  if coalesce(tail, '') = '' and exists (select 1 from registrations where email = who and not paid and pay_method = '銀行轉帳')
    then raise exception '銀行轉帳請填末五碼'; end if;
  update registrations set paid_on = paid_date, bank_tail = coalesce(tail, ''), reported_at = now() where email = who and not paid;
  get diagnostics n = row_count;
  if n = 0 then raise exception '這個 Email 沒有未繳費的報名'; end if;
  return n;
end $$;

-- 不論有沒有報名都不回傳結果，避免被拿來查別人；同一 Email 每小時最多排一封
create function public.send_status(mail text) returns void
language plpgsql security definer set search_path = public as $$
declare who text := lower(trim(mail)); lines text;
begin
  select string_agg(format(E'%s（%s）\n　日期：%s\n　狀態：%s', c.name, c.quarter, c.dates,
      case when r.paid then '已繳費'
           when r.reported_at is not null then '已回報付款，等幹部核對'
           else '未繳費，報名時應付 ' || coalesce('NT$' || price_at(c.price, 0), c.price) || '，期限 ' || to_char(c.deadline, 'FMMM/FMDD') end),
    E'\n\n' order by c.sort)
  into lines from registrations r join courses c on c.id = r.course_id where r.email = who;
  if lines is null then return; end if;
  insert into mail_outbox (to_email, subject, body, dedupe)
  values (who, '【樂研社】你的報名狀態', lines || E'\n\n' || pay_text() || E'\n\nhttps://jackycheung0408.github.io/music-club-signup/',
    'status:' || who || ':' || to_char(now(), 'YYYYMMDDHH24'))
  on conflict (dedupe) do nothing;
end $$;

revoke execute on function public.require_names(), public.report_payment(text,date,text), public.send_status(text) from public, anon, authenticated;
grant execute on function public.report_payment(text,date,text), public.send_status(text) to anon, authenticated;
