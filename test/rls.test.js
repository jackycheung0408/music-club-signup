import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite({ extensions: { pgcrypto } });
const sql = (f) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8');
// Supabase 的角色、auth.* 和「新資料表自動授權」在這裡模擬
await db.exec(`create role anon; create role authenticated; create schema auth; create schema extensions; grant usage on schema extensions to anon, authenticated;
  create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;`);
for (const f of ['schema.sql', 'courses.sql', 'private.example.sql', '002-no-login.sql', '003-admin.sql', '004-mail.sql', '005-wishes.sql', '006-reschedule.sql', '007-lockout.sql']) await db.exec(sql(f));
await db.exec(`update courses set max_people = 2, deadline = '2999-01-01' where id = 1; update courses set deadline = '2000-01-01' where id = 2;
  select set_admin_password('test-password-123'); set role anon;`);

const signup = (name, email = `${name}@x.tw`) => db.query(
  `insert into registrations (course_id,email,unit,emp_no,name_en,pay_method,bank_tail) values (1,$2,'U','NY1',$1,'現金','123')`, [name, email]);
const rows = async (t) => (await db.query(`select * from ${t}`)).rows;

assert.equal((await rows('courses')).length, 8);
await signup('A');
assert.deepEqual(Object.keys((await rows('public_regs'))[0]), ['id', 'course_id', 'unit', 'name_en']);
await assert.rejects(rows('registrations'), /permission denied/);
await assert.rejects(rows('admins'), /permission denied/);
await assert.rejects(db.query('delete from public_regs'), /permission denied/);
await assert.rejects(db.query(`update public_regs set name_en = 'x'`), /permission denied/);
await assert.rejects(db.query('delete from registrations'), /permission denied/);
await assert.rejects(db.query('delete from courses'), /permission denied/);
await assert.rejects(db.query(`insert into registrations (course_id,unit,name_en,pay_method,paid) values (1,'U','P','現金',true)`), /permission denied/);
await assert.rejects(signup('Z', ' A@X.TW '), /one_per_person/);
await assert.rejects(signup('Y', 'not-an-email'), /short_fields/);
await signup('B');
await assert.rejects(signup('C'), /名額已滿/);
const q = async (text, args) => (await db.query(text, args)).rows;
await assert.rejects(q(`insert into registrations (course_id,email,unit,name_en,pay_method) values (2,'l@x.tw','U','L','現金')`), /已截止/);
await assert.rejects(q(`select set_admin_password('hacked-password')`), /permission denied/);
await assert.rejects(q('select * from admin_secret'), /permission denied/);
await assert.rejects(q(`select * from admin_list('wrong')`), /密碼錯誤/);
await assert.rejects(q(`select admin_delete('wrong', 1)`), /密碼錯誤/);
const pw = 'test-password-123';
const [a, b] = await q('select * from admin_list($1)', [pw]);
assert.equal(a.emp_no, 'NY1');
await q('select admin_set_paid($1,$2,true)', [pw, a.id]);
await assert.rejects(q('select cancel_registration(1,$1)', [a.email]), /已繳費/);
await assert.rejects(q('select cancel_registration(1,$1)', ['no@x.tw']), /沒有這個 Email/);
await q('select cancel_registration(1,$1)', [b.email.toUpperCase()]);
await q('select admin_delete($1,$2)', [pw, a.id]);
assert.equal((await q('select * from public_regs')).length, 0);
const course = { quarter: '2027Q2', name: '鼓班', location: 'x', class_time: 'x', teacher: '新老師', dates: '4/1', min_people: 2, max_people: 4, price: 'x', deadline: '2027-04-01', bio: '簡介' };
await q('select admin_save_course($1,$2)', [pw, JSON.stringify(course)]);
const [added] = await q(`select * from courses where name = '鼓班'`);
await q('select admin_save_course($1,$2)', [pw, JSON.stringify({ ...added, name: '爵士鼓班', deadline: '2027-04-02' })]);
assert.equal((await q(`select * from courses where name = '爵士鼓班'`)).length, 1);
// 寄信
const key = 'k'.repeat(32);
await assert.rejects(q('select set_mail_key($1)', [key]), /permission denied/);
await assert.rejects(q('select * from mail_outbox'), /permission denied/);
await db.exec(`reset role; delete from mail_outbox; select set_mail_key('${key}');
  update courses set min_people = 2, max_people = 6, deadline = '2999-01-01', price = '2 人 NT$1,500／3 人 NT$1,200', dates = '1/14、2/18' where id = 3; set role anon;`);
const join3 = (m) => q(`insert into registrations (course_id,email,unit,name_en,pay_method) values (3,$1,'U','N','現金')`, [m]);
await join3('m1@x.tw'); await join3('m2@x.tw'); await join3('m3@x.tw');
await assert.rejects(q(`select * from mail_take('bad')`), /金鑰錯誤/);
const got = await q('select * from mail_take($1)', [key]);
assert.equal(got.length, 3);
assert.match(got[0].body, /應付金額：NT\$1500/);
assert.equal((await q('select * from mail_take($1)', [key])).length, 0);
await q('select mail_retry($1,$2)', [key, got[0].id]);
assert.equal((await q('select * from mail_take($1)', [key])).length, 1);
await assert.rejects(q('select admin_notify($1,3)', [pw]), /截止日過後/);
await db.exec(`reset role; update courses set deadline = '2000-01-01' where id = 3; update registrations set paid = true where email = 'm1@x.tw';`);
assert.equal((await q('select admin_notify($1,3) as n', [pw]))[0].n, 3);
assert.equal((await q('select admin_notify($1,3) as n', [pw]))[0].n, 0);
assert.match((await q(`select body from mail_outbox where to_email = 'm1@x.tw' and dedupe like 'notice:%'`))[0].body, /退你 NT\$300/);
const reminders = async (t) => { await q('select queue_reminders($1)', [t]); return (await q(`select * from mail_outbox where dedupe like 'remind:%'`)).length; };
assert.equal(await reminders('2027-01-13T11:00:00+08:00'), 0);
assert.equal(await reminders('2027-01-13T12:01:00+08:00'), 3);
assert.equal(await reminders('2027-01-13T13:00:00+08:00'), 3);
// 同一 Email 每天最多 5 封
await db.exec(`delete from mail_outbox; insert into mail_outbox (to_email,subject,body) select 'z@x.tw','s','b' from generate_series(1,9);`);
assert.equal((await q('select * from mail_take($1)', [key])).length, 5);
assert.equal((await q('select * from mail_take($1)', [key])).length, 0);
// 許願池（回到匿名身分）
await db.exec(`set role anon`);
await q(`insert into wishes (wish, nickname) values ('想學爵士鼓', 'Ming')`);
await assert.rejects(q(`insert into wishes (wish, votes) values ('灌票', 999)`), /permission denied/);
await assert.rejects(q('delete from wishes'), /permission denied/);
const [w] = await q('select * from wishes');
await q('select plus_wish($1)', [w.id]);
assert.equal((await q('select votes from wishes'))[0].votes, 2);
await assert.rejects(q(`select admin_delete_wish('wrong', $1)`, [w.id]), /密碼錯誤/);
await q('select admin_delete_wish($1, $2)', [pw, w.id]);
assert.equal((await q('select * from wishes')).length, 0);
// 改期通知
await db.exec(`reset role; delete from mail_outbox; update courses set description = 'x' where id = 3;`);
assert.equal((await q('select * from mail_outbox')).length, 0);
await db.exec(`update courses set dates = '1/21、2/25' where id = 3;`);
const moved = await q('select * from mail_outbox');
assert.equal(moved.length, 3);
assert.match(moved[0].body, /1\/21、2\/25/);
// 密碼下限與鎖定
await db.exec(`reset role`);
await assert.rejects(q(`select set_admin_password('abc')`), /至少 4 字/);
await db.exec(`select set_admin_password('k7Qz'); set role anon;`);
const tryPw = (x) => q('select * from admin_list($1)', [x]);
await assert.rejects(q(`select setval('admin_fails', 1)`), /permission denied/);
for (let i = 0; i < 4; i++) await assert.rejects(tryPw('bad'), /密碼錯誤/);
await tryPw('k7Qz'); // 成功會歸零
for (let i = 0; i < 5; i++) await assert.rejects(tryPw('bad'), /密碼錯誤/);
await assert.rejects(tryPw('k7Qz'), /15 分鐘/);
await db.exec(`reset role; select setval('admin_locked_until', 0); set role anon;`);
await tryPw('k7Qz');
console.log('ok');
