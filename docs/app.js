import { createApi } from './api.js';

const $ = (s) => document.querySelector(s);
const app = $('#app'), dlg = $('#dlg'), form = $('#form');
let api, courseId;

// 一律用 textContent 寫入，使用者填的內容不會被當成 HTML
function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids.flat().filter((k) => k !== false && k != null));
  return el;
}
const btn = (text, onclick, props) => h('button', { type: 'button', textContent: text, onclick, ...props });

function openForm(course) {
  courseId = course.id;
  $('#dlgTitle').textContent = `報名 ${course.name}`;
  $('#formError').textContent = '';
  dlg.showModal();
}

function card(course, data) {
  const regs = data.regs.filter((r) => r.course_id === course.id);
  const full = regs.length >= course.max_people;
  const status = !course.is_open ? '已截止' : full ? '額滿' : regs.length >= course.min_people ? '已達開班人數' : `差 ${course.min_people - regs.length} 人開班`;
  const bio = data.teachers.find((t) => t.name === course.teacher)?.bio;
  const cols = ['單位', '英文姓名'];
  return h('section', { className: 'card' },
    h('div', { className: 'top' }, h('h2', { textContent: course.name }), h('span', { className: 'badge', textContent: `${regs.length}/${course.max_people}・${status}` })),
    h('div', { textContent: `${course.dates}　${course.class_time}　${course.location}` }),
    h('div', { textContent: course.price }),
    h('div', { className: 'mute', textContent: course.description }),
    h('details', {}, h('summary', { textContent: `師資：${course.teacher}` }), h('p', { textContent: bio ?? '' })),
    regs.length > 0 && h('div', { className: 'scroll' }, h('table', {},
      h('tr', {}, cols.map((c) => h('th', { textContent: c }))),
      regs.map((r) => h('tr', {}, [r.unit, r.name_en].map((v) => h('td', { textContent: v })))))),
    h('p', {}, btn('我要報名', () => openForm(course), { className: 'primary', disabled: full || !course.is_open })),
  );
}

async function render() {
  const data = await api.load();
  const quarters = [...new Set(data.courses.map((c) => c.quarter))].sort().reverse();
  app.replaceChildren(
    data.settings.length > 0 ? h('section', { className: 'card' }, h('h2', { textContent: '繳費資訊' }), data.settings.map((s) => h('div', { textContent: `${s.key}：${s.value}` }))) : '',
    ...quarters.flatMap((q) => [h('h2', { textContent: q }), ...data.courses.filter((c) => c.quarter === q).map((c) => card(c, data))]),
  );
}

$('#close').onclick = () => dlg.close();
form.onsubmit = async (e) => {
  e.preventDefault();
  const button = form.querySelector('.primary');
  button.disabled = true;
  const row = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
  try { await api.signup({ ...row, course_id: courseId }); dlg.close(); await render(); }
  catch (err) { $('#formError').textContent = err.message.includes('one_per_person') ? '這個 Email 已經報名過這堂課了' : err.message; }
  finally { button.disabled = false; }
};

try { api = await createApi(); await render(); }
catch (e) { app.textContent = e.message; }
