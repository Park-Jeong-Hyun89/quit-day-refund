// 환불 예상 금액 계산. 브라우저와 Node가 같은 파일을 쓴다. 금액은 원 단위에서 버린다.
export const KINDS = {
  gym: { slug: "gym", category: "services-fitness-gyms", name: "헬스장", rule: "prorated", unit: "day", paid: 600000, months: 12, monthly: true },
  yoga: { slug: "yoga-pilates", category: "services-fitness-yoga", name: "요가·필라테스", rule: "prorated", unit: "day", paid: 900000, months: 6, monthly: true },
  pt: { slug: "pt", category: "services-fitness-pt", name: "횟수제 PT", rule: "prorated", unit: "session", paid: 1000000, sessions: 20 },
  academy: { slug: "academy", category: "services-education", name: "학원", rule: "academy", unit: "day", paid: 900000, months: 3 },
};

/** 낸 돈과 한 달권 값의 한도. 입력, 계산, 링크가 같이 쓴다. */
export const MOST = 1e9;

const DAY = 86400000;
function toTime(ymd) {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(ymd ?? "") ? Date.parse(`${ymd}T00:00:00Z`) : NaN;
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== ymd) throw new Error("날짜를 확인해 주세요");
  return t;
}
/** 달력에 있는 날짜인지. "2026-13-45"는 아니다. */
export const isDay = (ymd) => { try { toTime(ymd); return true; } catch { return false; } };
export const addDays = (ymd, n) => new Date(toTime(ymd) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((toTime(to) - toTime(from)) / DAY);
export function addMonths(ymd, n) {
  toTime(ymd);
  const [y, m, d] = ymd.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** 이용한 몫과 위약금 10%를 뺀다. used가 0이면 시작 전이다. */
export function prorated({ paid, total, used }) {
  const cost = Math.floor((paid * Math.min(used, total)) / total);
  const penalty = Math.floor(paid / 10);
  return { refund: Math.max(0, paid - cost - penalty), used: cost, penalty };
}

/** 학원: 그만둔 달은 지난 비율로, 남은 달은 전액. elapsed/length는 그 달에 지난 몫. */
export function academy({ paid, months, monthIndex, elapsed, length }) {
  const [top, bottom] = elapsed <= 0 ? [1, 1] : elapsed * 3 < length ? [2, 3] : elapsed * 2 < length ? [1, 2] : [0, 1];
  const refund = Math.floor((paid * ((months - monthIndex - 1) * bottom + top)) / (months * bottom));
  return { refund, used: paid - refund, penalty: 0 };
}

function check(kind, input) {
  const k = KINDS[kind];
  if (!k) throw new Error("업종을 골라 주세요");
  if (!Number.isInteger(input.paid) || input.paid < 0 || input.paid > MOST) throw new Error("낸 금액을 확인해 주세요");
  if (k.unit === "session") {
    if (!Number.isInteger(input.sessions) || input.sessions < 1 || input.sessions > 500) throw new Error("전체 횟수를 확인해 주세요");
  } else if (!Number.isInteger(input.months) || input.months < 1 || input.months > 36) throw new Error("기간은 1~36개월로 적어 주세요");
  return k;
}

export function quote(kind, input) {
  const k = check(kind, input);
  const { paid } = input;
  if (k.unit === "session") {
    const n = input.usedSessions;
    if (!Number.isInteger(n) || n < 0) throw new Error("쓴 횟수를 확인해 주세요");
    return { ...prorated({ paid, total: input.sessions, used: n }), days: Math.min(n, input.sessions), total: input.sessions };
  }
  const { start, months, quit } = input;
  const total = daysBetween(start, addMonths(start, months));
  const days = Math.min(total, Math.max(0, daysBetween(start, quit) + 1)); // 그만두는 날까지 다닌 것으로 센다
  if (k.rule === "prorated") return { ...prorated({ paid, total, used: days }), days, total };
  let i = 0;
  while (i < months - 1 && daysBetween(addMonths(start, i + 1), quit) >= 0) i++;
  const from = addMonths(start, i), length = daysBetween(from, addMonths(start, i + 1));
  const elapsed = days === 0 ? 0 : Math.min(length, daysBetween(from, quit) + 1);
  return { ...academy({ paid, months, monthIndex: i, elapsed, length }), days, total, monthIndex: i };
}

/** 시작 전(0)부터 끝까지 하루 또는 한 번마다의 금액. */
export function series(kind, input) {
  const k = check(kind, input);
  const n = k.unit === "session" ? input.sessions : daysBetween(input.start, addMonths(input.start, input.months));
  return Array.from({ length: n + 1 }, (_, i) =>
    k.unit === "session" ? { i, ...quote(kind, { ...input, usedSessions: i }) } : { i, date: addDays(input.start, i - 1), ...quote(kind, { ...input, quit: addDays(input.start, i - 1) }) });
}

/** 지금 금액을 받을 수 있는 마지막 날과 그다음 금액. 더 줄지 않으면 null. */
export function nextDrop(kind, input) {
  const s = series(kind, input), now = quote(kind, input);
  const next = s.find((p) => p.i > now.days && p.refund < now.refund);
  return next ? { last: addDays(next.date, -1), before: now.refund, after: next.refund } : null;
}

/** 장기권을 중간에 그만둔 값과, 그날까지 한 달권을 이어 산 값. 시작 전이면 null. */
export function versusMonthly(input, monthly) {
  if (!Number.isInteger(monthly) || monthly <= 0 || monthly > MOST) return null;
  const q = quote("gym", input);
  if (q.days === 0) return null;
  let months = 1;
  while (daysBetween(input.start, addMonths(input.start, months)) < q.days) months++;
  return { spent: input.paid - q.refund, months, rolled: months * monthly };
}
