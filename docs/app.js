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
  const n = regs.length, max = course.max_people;
  const full = n >= max, closed = !course.is_open;
  const status = closed ? '已截止' : full ? '額滿' : n >= course.min_people ? '確定開班' : `差 ${course.min_people - n} 人開班`;
  const bio = data.teachers.find((t) => t.name === course.teacher)?.bio;
  return h('article', { className: 'card' },
    h('h3', { textContent: course.name }),
    h('div', { className: 'dates' }, course.dates.split('、').map((d) => h('span', { textContent: d }))),
    h('div', { textContent: `${course.class_time}，${course.location}` }),
    h('div', { textContent: course.price }),
    h('div', { className: 'mute', textContent: course.description }),
    h('details', {}, h('summary', { textContent: `老師：${course.teacher}` }), h('p', { textContent: bio ?? '' })),
    h('div', { className: 'seats', ariaHidden: 'true' }, Array.from({ length: max }, (_, i) => h('i', { className: i < n ? 'on' : '' }))),
    h('div', { className: 'status' }, h('span', { textContent: status }), h('span', { textContent: `${n} / ${max} 人` })),
    n > 0 && h('ul', { className: 'people' }, regs.map((r) => h('li', { textContent: `${r.name_en}・${r.unit}` }))),
    btn(closed ? '已截止' : full ? '額滿了' : '我要報名', () => openForm(course), { className: 'primary', disabled: full || closed }),
  );
}

async function render() {
  const data = await api.load();
  const quarters = [...new Set(data.courses.map((c) => c.quarter))].sort().reverse();
  app.replaceChildren(
    ...quarters.flatMap((q) => [h('h2', { className: 'quarter', textContent: q }), h('div', { className: 'grid' }, data.courses.filter((c) => c.quarter === q).map((c) => card(c, data)))]),
    data.settings.length > 0 ? h('section', { className: 'pay' }, h('h2', { textContent: '繳費資訊' }), data.settings.map((s) => h('div', { textContent: `${s.key}：${s.value}` }))) : '',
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
