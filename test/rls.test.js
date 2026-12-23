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
for (const f of ['schema.sql', 'courses.sql', 'private.example.sql', '002-no-login.sql', '003-admin.sql']) await db.exec(sql(f));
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
console.log('ok');
