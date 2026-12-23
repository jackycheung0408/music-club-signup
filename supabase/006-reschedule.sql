-- 改期通知：課程的日期、時間或地點改了，寄信給該班已報名的人。在 005 之後執行。
create function public.mail_on_reschedule() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (old.dates, old.class_time, old.location) is distinct from (new.dates, new.class_time, new.location) then
    -- 還沒寄出的舊提醒作廢
    delete from mail_outbox o using registrations r
      where r.course_id = new.id and o.sent_at is null and o.dedupe like 'remind:' || r.id || ':%';
    insert into mail_outbox (to_email, subject, body)
    select r.email, '【樂研社】課程異動：' || new.name,
      format(E'%s 的上課資訊有更動。\n\n上課日期：%s\n（原：%s）\n時間：%s\n（原：%s）\n地點：%s\n（原：%s）\n\n如果無法配合，請回信告訴幹部。',
        new.name, new.dates, old.dates, new.class_time, old.class_time, new.location, old.location)
    from registrations r where r.course_id = new.id;
  end if;
  return null;
end $$;
create trigger mail_on_reschedule after update on public.courses for each row execute function public.mail_on_reschedule();
revoke execute on function public.mail_on_reschedule() from public, anon, authenticated;
