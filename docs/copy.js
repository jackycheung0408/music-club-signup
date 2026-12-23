// 可以複製的值：LINE ID，或 8 碼以上的帳號（中間可有 - 或空格）
export function copyValue(text) {
  const id = text.match(/LINE ID[：:]\s*([\w.-]+)/i);
  if (id) return id[1];
  return text.match(/\d(?:[- ]?\d){7,}/)?.[0].replace(/\D/g, '') ?? null;
}
