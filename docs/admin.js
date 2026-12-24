import { createApi } from './api.js?v=16';
import { $, h, btn } from './dom.js';
import { currentTier } from './price.js';

const app = $('#app'), login = $('#login'), dlg = $('#dlg'), form = $('#form');
let api, pw; // 密碼只留在這個分頁的記憶體，重新整理就要再輸入

async function act(fn) {
  try { await fn(); await render(); }
  catch (e) { alert(e.message); }
}

function edit(course, bio = '', focus) {
  form.reset();
  const values = course ?? { id: '', deadline: '', is_open: true };
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') el.checked = values[el.name];
    else el.value = el.name === 'bio' ? bio : values[el.name] ?? '';
  }
  $('#dlgTitle').textContent = course ? `編輯 ${course.name}` : '新增課程';
  $('#formError').textContent = '';
  dlg.showModal();
  if (focus) form.elements[focus].select();
}

async function render() {
  const [regs, data] = await Promise.all([api.rpc('admin_list', { pw }), api.load()]);
  const cols = ['Email', '單位', '工號', '中文姓名', '英文姓名', '繳費方式', '付款回報', '已繳費', ''];
  app.replaceChildren(
    h('p', {}, btn('新增課程', () => edit(), { className: 'primary' })),
    ...data.courses.flatMap((c) => {
      const mine = regs.filter((r) => r.course_id === c.id);
      return [
        h('h2', {}, `${c.quarter} ${c.name}（${mine.length}/${c.max_people}，已繳 ${mine.filter((r) => r.paid).length}，每人應繳 NT$${currentTier(c.price, mine.length)?.amount ?? '—'}） `,
          btn('改期', () => edit(c, data.teachers.find((t) => t.name === c.teacher)?.bio, 'dates'), { className: 'link' }), ' ',
          btn('編輯', () => edit(c, data.teachers.find((t) => t.name === c.teacher)?.bio), { className: 'link' }), ' ',
          mine.length > 0 && btn(mine.length >= c.min_people ? '寄開班通知' : '寄流班通知', () => confirm(`寄通知給 ${c.name} 的 ${mine.length} 人？`)
            && act(async () => alert(`已排入 ${await api.rpc('admin_notify', { pw, course: c.id })} 封信（寄過的不會重寄）`)), { className: 'link' })),
        mine.length === 0 ? h('div', { className: 'mute', textContent: '還沒有人報名' }) : h('div', { className: 'scroll' }, h('table', {},
          h('tr', {}, cols.map((t) => h('th', { textContent: t }))),
          mine.map((r) => h('tr', {},
            [r.email, r.unit, r.emp_no, r.name_zh, r.name_en, r.pay_method, r.reported_at ? `${r.paid ? '' : '待核對 '}${r.paid_on.slice(5).replace('-', '/')} ${r.bank_tail}` : r.bank_tail].map((v) => h('td', { textContent: v })),
            h('td', {}, h('input', { type: 'checkbox', checked: r.paid, ariaLabel: `${r.name_en} 已繳費`, onchange: (e) => act(() => api.rpc('admin_set_paid', { pw, reg: r.id, value: e.target.checked })) })),
            h('td', {}, btn('刪除', () => confirm(`刪除 ${r.name_en} 的報名？`) && act(() => api.rpc('admin_delete', { pw, reg: r.id })))),
          )))),
      ];
    }),
    h('h2', { textContent: '許願池' }),
    ...(data.wishes ?? []).map((w) => h('p', {}, `${w.wish}（+${w.votes}）${w.nickname} `,
      btn('刪除', () => confirm(`刪除願望「${w.wish}」？`) && act(() => api.rpc('admin_delete_wish', { pw, wish_id: w.id })), { className: 'link' }))),
  );
}

login.onsubmit = async (e) => {
  e.preventDefault();
  pw = login.elements.pw.value;
  try { api ??= await createApi(); await render(); login.hidden = true; }
  catch (err) { $('#loginError').textContent = err.message; }
};

form.onsubmit = async (e) => {
  e.preventDefault();
  const c = Object.fromEntries(new FormData(form));
  c.is_open = form.elements.is_open.checked;
  if (!c.id) delete c.id;
  try { await api.rpc('admin_save_course', { pw, c }); dlg.close(); await render(); }
  catch (err) { $('#formError').textContent = err.message; }
};
