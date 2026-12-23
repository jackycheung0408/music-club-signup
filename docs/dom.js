export const $ = (s) => document.querySelector(s);

// 一律用 textContent 寫入，使用者填的內容不會被當成 HTML
export function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids.flat().filter((k) => k !== false && k != null));
  return el;
}
export const btn = (text, onclick, props) => h('button', { type: 'button', textContent: text, onclick, ...props });

document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
