import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const sql = (f) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8');
// Supabase 的 auth.* 在這裡用假的代替
await db.exec(`create role authenticated; create schema auth;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('t.jwt', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
  grant usage on schema auth, public to authenticated;`);
await db.exec(sql('schema.sql'));
await db.exec(sql('courses.sql'));
await db.exec(sql('private.example.sql'));
await db.exec(`update courses set max_people = 2 where id = 1; set role authenticated;`);

let n = 0;
const as = (email, provider = 'google') => db.query(`select set_config('t.jwt', $1, false)`,
  [JSON.stringify({ sub: `00000000-0000-0000-0000-${String(++n).padStart(12, '0')}`, email, app_metadata: { provider } })]);
const signup = (course = 1) => db.query(
  `insert into registrations (course_id,user_id,email,unit,name_en,pay_method,paid) values ($1,gen_random_uuid(),'fake','U','N','現金',true)`, [course]);
const count = async (t) => (await db.query(`select * from ${t}`)).rows.length;

await as('evil@gmail.com');
assert.equal(await count('courses'), 0);
await assert.rejects(signup(), /row-level security/);
await as('fake@91app.com', 'email');
assert.equal(await count('courses'), 0, 'email provider blocked');

await as('a@91app.com');
assert.equal(await count('courses'), 8);
await signup();
const [row] = (await db.query('select * from registrations')).rows;
assert.equal(row.email, 'a@91app.com');
assert.equal(row.paid, false, 'cannot self-mark paid');
await db.query('update registrations set paid = true');
assert.equal((await db.query('select paid from registrations')).rows[0].paid, false);
await assert.rejects(count('admins'), /permission denied/);

await as('alumni@gmail.com');
await db.query('delete from registrations');
assert.equal(await count('registrations'), 1, 'cannot cancel others');
await signup();
await as('c@91app.com');
await assert.rejects(signup(), /名額已滿/);

await as('you@91app.com');
await db.query('update registrations set paid = true');
await db.query('delete from registrations');
assert.equal(await count('registrations'), 0);
console.log('ok');
