const { url, anonKey } = window.CONFIG;
const local = ['localhost', '127.0.0.1'].includes(location.hostname);

const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

async function supabaseApi() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const db = createClient(url, anonKey);
  const all = async (t, order) => check(await db.from(t).select('*').order(order));
  return {
    async load() {
      const [courses, teachers, settings, regs, wishes] = await Promise.all([
        all('courses', 'sort'), all('teachers', 'name'), all('settings', 'key'), all('public_regs', 'id'), all('wishes', 'id').catch(() => null),
      ]);
      return { courses, teachers, settings, regs, wishes };
    },
    signup: async (row) => check(await db.from('registrations').insert(row)),
    wish: async (row) => check(await db.from('wishes').insert(row)),
    cancel: async (course, mail) => check(await db.rpc('cancel_registration', { course, mail })),
    rpc: async (name, args) => check(await db.rpc(name, args)),
  };
}

// 本機示範模式：假資料、只存在記憶體
function demoApi() {
  let n = 2;
  const courses = [
    { id: 1, quarter: '示範', name: '吉他班', location: '會議室', class_time: '19:00-20:00', teacher: '示範老師', dates: '1/1、2/1', deadline: '2999-01-01', min_people: 3, max_people: 4, price: '3 人 NT$1,500', description: '示範課程', is_open: true },
    { id: 2, quarter: '示範', name: '歌唱班', location: '會議室', class_time: '19:00-20:00', teacher: '示範老師', dates: '1/8、2/8', deadline: '2999-01-01', min_people: 1, max_people: 1, price: 'NT$1,800', description: '', is_open: true },
  ];
  let regs = [{ id: 1, course_id: 2, unit: 'ABC', name_en: 'Ming' }];
  let wishes = [{ id: 1, wish: '想開爵士鼓班', nickname: 'Ming', votes: 3 }];
  return {
    load: async () => ({ courses, teachers: [{ name: '示範老師', bio: '示範簡介' }], settings: [{ key: '備註', value: '示範模式：資料不會儲存。' }], regs, wishes }),
    wish: async (row) => { wishes = [...wishes, { ...row, id: n++, votes: 1 }]; },
    signup: async (row) => { regs = [...regs, { ...row, id: n++ }]; },
    cancel: async (course, mail) => { regs = regs.filter((r) => r.course_id !== course || r.email !== mail); },
    rpc: async (name, args) => {
      if (name !== 'plus_wish') throw new Error('示範模式沒有管理功能');
      wishes = wishes.map((w) => (w.id === args.wish_id ? { ...w, votes: w.votes + 1 } : w));
    },
  };
}

export async function createApi() {
  if (url && anonKey) return supabaseApi();
  if (local) return demoApi();
  throw new Error('網站尚未設定資料庫（docs/config.js）');
}
