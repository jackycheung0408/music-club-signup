import { createApi } from './api.js?v=3';
import { $, h, btn } from './dom.js';

const app = $('#app'), dlg = $('#dlg'), form = $('#form'), cancelDlg = $('#cancelDlg'), cancelForm = $('#cancelForm');
let api, courseId;
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });

function open(dialog, course, title) {
  courseId = course.id;
  dialog.querySelector('h2').textContent = `${title} ${course.name}`;
  dialog.querySelector('.error').textContent = '';
  dialog.showModal();
}

function row(course, data) {
  const regs = data.regs.filter((r) => r.course_id === course.id);
  const n = regs.length, max = course.max_people;
  const full = n >= max, closed = !course.is_open || today > course.deadline;
  const status = closed ? '已截止' : full ? '額滿' : n >= course.min_people ? '確定開班' : `差 ${course.min_people - n} 人開班`;
  const bio = data.teachers.find((t) => t.name === course.teacher)?.bio;
  return h('article', { className: 'course' },
    h('div', {}, h('h3', { textContent: course.name }), h('div', { className: 'mute', textContent: course.teacher })),
    h('div', {}, h('div', { textContent: course.dates }), h('div', { className: 'mute', textContent: `${course.class_time}　${course.location}` })),
    h('div', { textContent: course.price }),
    h('div', {}, h('strong', { textContent: `${n} / ${max} 人` }), h('div', { className: 'mute', textContent: status }), h('div', { className: 'mute', textContent: `${course.deadline.slice(5).replace('-', '/')} 截止` })),
    h('div', { className: 'actions' },
      btn('我要報名', () => open(dlg, course, '報名'), { className: 'primary', disabled: full || closed }),
      n > 0 && btn('取消報名', () => open(cancelDlg, course, '取消報名'), { className: 'link' })),
    h('details', { className: 'more' }, h('summary', { textContent: n > 0 ? `課程介紹與名單（${n}）` : '課程介紹' }),
      h('p', { textContent: course.description }),
      h('p', { className: 'mute', textContent: bio ?? '' }),
      n > 0 && h('p', { textContent: regs.map((r) => `${r.name_en}（${r.unit}）`).join('、') })),
  );
}

async function render() {
  const data = await api.load();
  const quarters = [...new Set(data.courses.map((c) => c.quarter))].sort().reverse();
  app.replaceChildren(
    data.settings.length > 0 ? h('section', { className: 'pay' }, data.settings.map((s) => h('div', { textContent: `${s.key}：${s.value}` }))) : '',
    ...quarters.flatMap((q) => [h('h2', { textContent: `${q} 社課` }), h('div', { className: 'list' }, data.courses.filter((c) => c.quarter === q).map((c) => row(c, data)))]),
  );
}

function submit(target, dialog, action) {
  target.onsubmit = async (e) => {
    e.preventDefault();
    const button = target.querySelector('.primary');
    button.disabled = true;
    const values = Object.fromEntries([...new FormData(target)].map(([k, v]) => [k, v.trim()]));
    try { await action(values); dialog.close(); target.reset(); await render(); }
    catch (err) { target.querySelector('.error').textContent = err.message.includes('one_per_person') ? '這個 Email 已經報名過這堂課了' : err.message; }
    finally { button.disabled = false; }
  };
}
submit(form, dlg, (values) => api.signup({ ...values, course_id: courseId }));
submit(cancelForm, cancelDlg, ({ email }) => api.cancel(courseId, email));

try { api = await createApi(); await render(); }
catch (e) { app.textContent = e.message; }
