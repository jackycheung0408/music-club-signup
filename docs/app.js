import { createApi } from './api.js?v=16';
import { $, h, btn } from './dom.js';
import { tiers, currentTier } from './price.js';
import { copyValue } from './copy.js';

// 老師照片：新老師要放照片時，把檔案放進 docs/teachers/ 並在這裡加一行
const PHOTOS = { 阿中: 'azhong', 浚瑋: 'weiwei', 吉米: 'jimmy', 升Re: 're', 米勒: 'miller', Echo: 'echo' };
const app = $('#app'), dlg = $('#dlg'), form = $('#form'), cancelDlg = $('#cancelDlg'), cancelForm = $('#cancelForm');
let api, courseId, data;
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });

function open(dialog, course, title) {
  courseId = course.id;
  if (dialog === dlg) fill();
  if (dialog === dlg) $('#payHint').textContent = `報名後請先付 ${upfront(course)}，降價會退差額，沒開班全額退費。確認信寄到上面的 Email。`;
  dialog.querySelector('h2').textContent = `${title} ${course.name}`;
  dialog.querySelector('.error').textContent = '';
  dialog.showModal();
}

// 記住上次填的資料，報第二班不用重打；只存在使用者自己的瀏覽器
const PROFILE = ['email', 'unit', 'unit_other', 'emp_no', 'name_zh', 'name_en', 'pay_method'];
function fill() {
  const saved = JSON.parse(localStorage.getItem('profile') ?? '{}');
  for (const k of PROFILE) if (saved[k]) form.elements[k].value = saved[k];
  // 記住的繳費方式已經停用時，選回第一個
  if (form.elements.pay_method.selectedIndex < 0) form.elements.pay_method.selectedIndex = 0;
  syncFields();
}

function ask(dialog) {
  const target = dialog.querySelector('form');
  target.elements.email.value = JSON.parse(localStorage.getItem('profile') ?? '{}').email ?? '';
  if (target.elements.paid_date) Object.assign(target.elements.paid_date, { max: today, value: today });
  dialog.querySelector('.error').textContent = '';
  dialog.showModal();
}

function notice(title, text) {
  $('#doneTitle').textContent = title;
  $('#doneBody').replaceChildren(h('p', { textContent: text }));
  $('#done').showModal();
}

// 台北時間的日期相減，0 代表今天截止
const daysLeft = (deadline) => Math.round((Date.parse(deadline) - Date.parse(today)) / 86400000);
const countdown = (days) => (days === 0 ? '今天截止' : `剩 ${days} 天`);

// 進度條：直線標出開班人數，載入時從 0 長到目前人數
function bar(course, n) {
  const pct = (v) => `${Math.min(100, (v / course.max_people) * 100)}%`;
  const el = h('div', { className: n >= course.min_people ? 'bar go' : 'bar', role: 'img', ariaLabel: `已報名 ${n} 人，${course.min_people} 人開班，上限 ${course.max_people} 人` },
    h('i'), course.min_people < course.max_people && h('b'));
  el.style.setProperty('--n', pct(n));
  el.style.setProperty('--min', pct(course.min_people));
  return el;
}

// 各班一列，點了跳到該班
function overview(courses) {
  return h('section', {},
    h('h2', { textContent: '各班概況' }),
    h('ul', { className: 'overview' }, courses.map((c) => {
      const n = data.regs.filter((r) => r.course_id === c.id).length;
      const closed = !c.is_open || today > c.deadline;
      const status = closed ? '已截止' : n >= c.max_people ? '額滿' : n >= c.min_people ? '確定開班' : `差 ${c.min_people - n} 人`;
      return h('li', {}, h('a', { href: `#c${c.id}` },
        h('span', { textContent: c.name }), bar(c, n),
        h('span', { className: 'count', textContent: `${n} / ${c.max_people}` }),
        h('span', { className: !closed && n >= c.min_people ? 'status go' : 'status', textContent: status })));
    })));
}

// 單一班別的人數、狀態、上課資訊和按鈕
function parts(course) {
  const regs = data.regs.filter((r) => r.course_id === course.id);
  const n = regs.length, max = course.max_people;
  const full = n >= max, closed = !course.is_open || today > course.deadline;
  const status = closed ? '已截止' : full ? '額滿' : n >= course.min_people ? '確定開班' : `差 ${course.min_people - n} 人開班`;
  return {
    n,
    badge: h('span', { className: !closed && n >= course.min_people ? 'status go' : 'status', textContent: `${status} · ${n} / ${max} 人` }),
    bar: bar(course, n),
    info: h('dl', {}, [['日期', course.dates], ['時間', course.class_time], ['地點', course.location], ['截止', course.deadline.slice(5).replace('-', '/') + (closed ? '' : `（${countdown(daysLeft(course.deadline))}）`)]]
      .flatMap(([k, v]) => [h('dt', { textContent: k }), h('dd', { textContent: v })])),
    names: n > 0 && h('p', { className: 'mute', textContent: `已報名：${regs.map((r) => `${r.name_en}（${r.unit}）`).join('、')}` }),
    actions: (label) => h('div', { className: 'actions' },
      btn(closed ? '已截止' : full ? '額滿了' : label, () => open(dlg, course, '報名'), { className: 'primary', disabled: full || closed }),
      n > 0 && btn('取消報名', () => open(cancelDlg, course, '取消報名'), { className: 'link' })),
  };
}

function teacher(course) {
  const bio = data.teachers.find((t) => t.name === course.teacher)?.bio;
  // 老師欄位格式是「樂團或稱號 - 名字」
  const [group, nick] = course.teacher.includes(' - ') ? course.teacher.split(' - ') : ['', course.teacher];
  return h('section', { className: 'teacher' },
    PHOTOS[nick] && h('img', { src: `teachers/${PHOTOS[nick]}.jpg?v=2`, alt: `${nick} 老師`, loading: 'lazy' }),
    h('div', {}, h('strong', { textContent: nick }), h('span', { className: 'mute', textContent: group }),
      h('p', { textContent: bio ?? '' })));
}

// 「吼腔班 A 班」這類名稱併成一張卡，各班在卡片裡分開報名
const SLOT = /^(.+班) ([A-Z] 班)$/;
function cards(courses) {
  const groups = Map.groupBy ? Map.groupBy(courses, key) : courses.reduce((m, c) => m.set(key(c), [...(m.get(key(c)) ?? []), c]), new Map());
  return [...groups].map(([name, list]) => (list.length > 1 ? groupCard(name, list) : card(list[0])));
}
function key(course) {
  return course.name.match(SLOT)?.[1] ?? course.name;
}

function card(course) {
  const p = parts(course);
  return h('article', { className: 'course', id: `c${course.id}` },
    h('div', { className: 'head' }, h('h3', { textContent: course.name }), p.badge),
    p.bar,
    h('p', { className: 'desc', textContent: course.description }),
    teacher(course),
    price(course, p.n),
    p.info,
    p.names,
    p.actions('我要報名'),
  );
}

function groupCard(name, list) {
  const [first] = list;
  const samePrice = list.every((c) => c.price === first.price && c.dates.split('、').length === first.dates.split('、').length);
  return h('article', { className: 'course group' },
    h('div', { className: 'head' }, h('h3', { textContent: name }), h('span', { className: 'status', textContent: `${list.length} 班擇一報名` })),
    h('p', { className: 'desc', textContent: first.description }),
    teacher(first),
    samePrice && price(first, 0),
    h('div', { className: 'slots' }, list.map((c) => {
      const p = parts(c), slot = c.name.match(SLOT)[2];
      return h('section', { className: 'slot', id: `c${c.id}` },
        h('div', { className: 'head' }, h('h4', { textContent: slot }), p.badge),
        p.bar, !samePrice && price(c, p.n), p.info, p.names, p.actions(`報名 ${slot}`));
    })),
  );
}

// 每人費用依開班人數分級，目前適用的那一級放大顯示
function price(course, n) {
  const now = currentTier(course.price, n);
  if (!now) return h('p', { textContent: course.price });
  const cheaper = tiers(course.price).filter((t) => t.people > n && t.people > now.people);
  // 日期未定的班，一季一樣是 3 堂
  const lessons = /\d/.test(course.dates) ? course.dates.split('、').length : 3;
  const each = Math.round(Number(now.amount.replace(/,/g, '')) / lessons).toLocaleString('en-US');
  return h('div', { className: 'price' },
    h('span', { textContent: '每人' }), h('strong', { textContent: `NT$${now.amount}` }),
    h('span', { textContent: `${lessons} 堂，平均每堂 NT$${each}` }),
    cheaper.length > 0 && h('span', { className: 'mute', textContent: cheaper.map((t) => `滿 ${t.people} 人降為 NT$${t.amount}`).join('，') }));
}

const copyBtn = (key, copy) => btn('複製', async (e) => {
  const button = e.currentTarget;
  await navigator.clipboard.writeText(copy);
  button.textContent = '已複製';
  setTimeout(() => { button.textContent = '複製'; }, 1500);
}, { className: 'copy', ariaLabel: `複製${key}` });

const payTable = (settings) => h('div', { className: 'scroll' }, h('table', {},
  h('tr', {}, ['方式', '帳號', ''].map((t) => h('th', { textContent: t }))),
  settings.filter((s) => s.key !== '備註').map(({ key, value }) => {
    const copy = copyValue(value);
    return h('tr', {}, h('td', { textContent: key }), h('td', { textContent: value }), h('td', {}, copy && copyBtn(key, copy)));
  })));

// 付款方式列成表格，備註放在表格下方
const payment = (settings) => h('section', { className: 'pay' },
  h('h2', { textContent: '付款方式' }), payTable(settings),
  h('div', { className: 'after' },
    btn('我已付款', () => ask($('#payDlg')), { className: 'primary' }),
    btn('寄我的報名狀態', () => ask($('#statusDlg')))),
  settings.filter((s) => s.key === '備註').map((s) => h('p', { className: 'mute', textContent: `備註：${s.value}` })));

// 報名時先收最高價（第一級）
const upfront = (course) => (tiers(course.price)[0] ? `NT$${tiers(course.price)[0].amount}` : course.price);

function showDone(mail) {
  const course = data.courses.find((c) => c.id === courseId);
  $('#doneTitle').textContent = `${course.name} 報名成功`;
  $('#doneBody').replaceChildren(
    h('div', { className: 'price' }, h('span', { textContent: '應付' }), h('strong', { textContent: upfront(course) })),
    h('p', { textContent: `請在 ${course.deadline.slice(5).replace('-', '/')} 前完成付款，逾期由幹部刪除報名。付款後請按頁面下方的「我已付款」回報。人數達到優惠級距會退差額，沒開班全額退費。` }),
    payTable(data.settings),
    h('p', { className: 'mute', textContent: `確認信會寄到 ${mail}，沒收到請看垃圾郵件匣。` }));
  $('#done').showModal();
}

function summary() {
  const count = (c) => data.regs.filter((r) => r.course_id === c.id).length;
  const openCourses = data.courses.filter((c) => c.is_open && today <= c.deadline);
  const next = openCourses.map((c) => c.deadline).sort()[0];
  const formed = data.courses.filter((c) => count(c) >= c.min_people).length;
  const el = $('#summary');
  el.hidden = false;
  el.replaceChildren(...[
    ['報名截止', next ? countdown(daysLeft(next)) : '已截止'],
    ['已報名', `${data.regs.length} 人次`],
    ['確定開班', `${formed} / ${data.courses.length} 班`],
  ].map(([k, v]) => h('span', {}, k, h('strong', { textContent: v }))));
}

const voted = () => JSON.parse(localStorage.getItem('voted') ?? '[]');

function wishes() {
  if (!data.wishes) return;
  $('#wishes').hidden = false;
  $('#wishList').replaceChildren(...[...data.wishes].sort((x, y) => y.votes - x.votes || y.id - x.id).map((w) =>
    h('li', {},
      h('span', {}, w.wish, w.nickname && h('span', { className: 'mute', textContent: `　${w.nickname}` })),
      btn(`+1（${w.votes}）`, async () => {
        try {
          await api.rpc('plus_wish', { wish_id: w.id });
          localStorage.setItem('voted', JSON.stringify([...voted(), w.id]));
          await render();
        } catch (e) { $('#wishError').textContent = e.message; }
      }, { disabled: voted().includes(w.id) }))));
}

async function render() {
  data = await api.load();
  // 依目前每人費用由高到低；同價維持原順序
  const cost = (c) => Number(currentTier(c.price, data.regs.filter((r) => r.course_id === c.id).length)?.amount.replace(/,/g, '') ?? 0);
  data.courses = [...data.courses].sort((x, y) => cost(y) - cost(x));
  summary();
  wishes();
  const quarters = [...new Set(data.courses.map((c) => c.quarter))].sort().reverse();
  app.replaceChildren(
    data.courses.length > 0 ? overview(data.courses.filter((c) => c.quarter === quarters[0])) : '',
    ...quarters.flatMap((q) => [h('h2', { textContent: `${q} 社課` }), h('div', { className: 'grid' }, cards(data.courses.filter((c) => c.quarter === q)))]),
    data.settings.length > 0 ? payment(data.settings) : '',
  );
}

// 用不到的欄位藏起來並停用，停用的欄位不會送出
function syncFields() {
  const { unit } = form.elements;
  const show = (id, on) => {
    const field = $(id);
    field.hidden = !on;
    field.querySelector('input').disabled = !on;
  };
  show('#otherField', unit.value === '其他');
  show('#empField', unit.value !== '畢業生');
}
form.addEventListener('change', syncFields);
form.addEventListener('reset', () => setTimeout(syncFields));
syncFields();

function submit(target, dialog, action, after) {
  target.onsubmit = async (e) => {
    e.preventDefault();
    const button = target.querySelector('.primary');
    button.disabled = true;
    const values = Object.fromEntries([...new FormData(target)].map(([k, v]) => [k, v.trim()]));
    try { await action(values); dialog.close(); target.reset(); await render(); after?.(values); }
    catch (err) { target.querySelector('.error').textContent = err.message.includes('one_per_person') ? '這個 Email 已經報名過這堂課了' : err.message; }
    finally { button.disabled = false; }
  };
}
submit(form, dlg, ({ unit_other: other, ...values }) => api.signup({ ...values, unit: other || values.unit, course_id: courseId }), (values) => {
  localStorage.setItem('profile', JSON.stringify(Object.fromEntries(PROFILE.map((k) => [k, values[k] ?? '']))));
  showDone(values.email);
});
submit($('#payForm'), $('#payDlg'), ({ email, paid_date, tail }) => api.rpc('report_payment', { mail: email, paid_date, tail }),
  () => notice('已收到付款回報', '幹部核對後會標記已繳費。'));
submit($('#statusForm'), $('#statusDlg'), ({ email }) => api.rpc('send_status', { mail: email }),
  () => notice('已送出', '如果這個 Email 有報名，幾分鐘內會收到信；沒收到請看垃圾郵件匣。'));
$('#wishForm').onsubmit = async (e) => {
  e.preventDefault();
  const target = e.currentTarget;
  $('#wishError').textContent = '';
  try {
    await api.wish(Object.fromEntries([...new FormData(target)].map(([k, v]) => [k, v.trim()])));
    target.reset();
    await render();
  } catch (err) { $('#wishError').textContent = err.message; }
};
submit(cancelForm, cancelDlg, ({ email }) => api.cancel(courseId, email));

try { api = await createApi(); await render(); }
catch (e) { app.textContent = e.message; }
