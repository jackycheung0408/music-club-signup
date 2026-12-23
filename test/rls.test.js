import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const sql = (f) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8');
// Supabase 的角色、auth.* 和「新資料表自動授權」在這裡模擬
await db.exec(`create role anon; create role authenticated; create schema auth;
  create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;`);
for (const f of ['schema.sql', 'courses.sql', 'private.example.sql', '002-no-login.sql']) await db.exec(sql(f));
await db.exec('update courses set max_people = 2 where id = 1; set role anon;');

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
console.log('ok');
