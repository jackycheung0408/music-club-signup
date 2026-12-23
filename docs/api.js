const { url, anonKey } = window.CONFIG;
const local = ['localhost', '127.0.0.1'].includes(location.hostname);

const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

async function supabaseApi() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const db = createClient(url, anonKey);
  const all = async (t, order) => check(await db.from(t).select('*').order(order));
  return {
    async user() {
      const { data: { session } } = await db.auth.getSession();
      return session && { id: session.user.id, email: session.user.email };
    },
    login: () => db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.href.split('#')[0] } }),
    logout: () => db.auth.signOut(),
    async load() {
      const [isMember, isAdmin, courses, teachers, settings, regs] = await Promise.all([
        db.rpc('is_member').then(check), db.rpc('is_admin').then(check),
        all('courses', 'sort'), all('teachers', 'name'), all('settings', 'key'), all('registrations', 'created_at'),
      ]);
      return { isMember, isAdmin, courses, teachers, settings, regs };
    },
    signup: async (row) => check(await db.from('registrations').insert(row)),
    cancel: async (id) => check(await db.from('registrations').delete().eq('id', id)),
    setPaid: async (id, paid) => check(await db.from('registrations').update({ paid }).eq('id', id)),
  };
}

// 本機示範模式：假資料、只存在記憶體
function demoApi() {
  const me = { id: 'demo', email: 'demo@example.com' };
  let n = 2;
  const courses = [
    { id: 1, quarter: '示範', name: '吉他班', location: '會議室', class_time: '19:00-20:00', teacher: '示範老師', dates: '1/1、2/1', min_people: 3, max_people: 4, price: '3 人 NT$1,500', description: '示範課程', is_open: true },
    { id: 2, quarter: '示範', name: '歌唱班', location: '會議室', class_time: '19:00-20:00', teacher: '示範老師', dates: '1/8、2/8', min_people: 1, max_people: 1, price: 'NT$1,800', description: '', is_open: true },
  ];
  let regs = [{ id: 1, course_id: 2, user_id: 'x', unit: 'ABC', emp_no: 'NY0000', name_zh: '王小明', name_en: 'Ming', pay_method: 'LINE Pay', bank_tail: '', paid: true }];
  return {
    user: async () => me, login() {}, logout() {},
    load: async () => ({ isMember: true, isAdmin: false, courses, teachers: [{ name: '示範老師', bio: '示範簡介' }], settings: [{ key: '備註', value: '示範模式：資料不會儲存。' }], regs }),
    signup: async (row) => { regs = [...regs, { ...row, id: n++, user_id: me.id, paid: false }]; },
    cancel: async (id) => { regs = regs.filter((r) => r.id !== id); },
    setPaid: async () => {},
  };
}

export async function createApi() {
  if (url && anonKey) return supabaseApi();
  if (local) return demoApi();
  throw new Error('網站尚未設定資料庫（docs/config.js）');
}
