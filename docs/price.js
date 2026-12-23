// 費用欄格式：「3 人 NT$1,500／4 人 NT$1,200」，金額是每人費用
export const tiers = (price) => [...price.matchAll(/(\d+)\s*人\s*NT\$\s*([\d,]+)/g)].map(([, people, amount]) => ({ people: Number(people), amount }));

// 目前人數適用的級距；還沒達開班人數時回傳第一級
export const currentTier = (price, n) => {
  const list = tiers(price);
  return list.filter((t) => t.people <= n).pop() ?? list[0];
};
