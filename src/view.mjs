// 화면 문구와 그림. 빌드할 때 첫 HTML을 만들고, 브라우저에서 같은 함수로 다시 그린다.
import { KINDS, MOST, addDays, daysBetween, quote, series, nextDrop, versusMonthly } from "./refund.mjs";

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const won = (n) => `${n.toLocaleString("ko-KR")}원`;
export const day = (ymd) => { const [, m, d] = ymd.split("-").map(Number); return `${m}월 ${d}일`; };
/** 받침이 있으면 을, 없거나 한글이 아니면 를 */
export const eul = (word) => { const c = word.charCodeAt(word.length - 1) - 0xac00; return `${word}${c >= 0 && c <= 11171 && c % 28 ? "을" : "를"}`; };
const full = (ymd) => `${ymd.slice(0, 4)}년 ${day(ymd)}`;

export function position(kind, input) {
  const q = quote(kind, input);
  return KINDS[kind].unit === "session" ? `${q.total}회 중 ${q.days}회를 쓰고 그만두면` : q.days === 0 ? "시작하기 전에 그만두면" : `${full(input.quit)}, ${q.days}일째에 그만두면`;
}

/** 학원 기준은 교습시간인데 이 계산은 날짜를 쓴다. 전액을 돌려받는 시작 전에는 차이가 없다. */
const estimated = (kind, input) => KINDS[kind].rule === "academy" && quote(kind, input).days > 0;

/** "이 결과 보내기"로 보내는 글 */
export const result = (kind, input) => `${KINDS[kind].name}에 ${won(input.paid)}을 냈다면, ${position(kind, input)} ${won(quote(kind, input).refund)}을 돌려받아요.${estimated(kind, input) ? " 날짜 기준 추정액이라 실제 교습시간에 따라 달라져요." : ""}`;

export function lines(kind, input) {
  const q = quote(kind, input), k = KINDS[kind];
  if (k.rule === "academy") return [["낸 돈", won(input.paid)], ["돌려받지 못하는 수강료", `−${won(q.used)}`]];
  return [["낸 돈", won(input.paid)], [k.unit === "session" ? `쓴 ${q.days}회` : `다닌 ${q.days}일`, `−${won(q.used)}`], ["위약금 최대 10%", `−${won(q.penalty)}`]];
}

export const hint = (kind, input) => `${next(kind, input)}${estimated(kind, input) ? " 날짜로 셈한 추정액입니다. 실제 교습시간에 따라 달라집니다." : ""}`.trim();
function next(kind, input) {
  const q = quote(kind, input), k = KINDS[kind];
  if (q.refund === 0) return "이 기준으로는 돌려받을 돈이 없습니다.";
  if (k.rule === "academy") {
    const d = nextDrop(kind, input);
    return d ? `${day(d.last)}까지 알리면 ${won(d.before)}, 다음 날부터는 ${won(d.after)}입니다.` : "";
  }
  const s = series(kind, input), last = s.findLast((p) => p.refund > 0);
  return k.unit === "session" ? `${last.i + 1}회부터는 돌려받을 돈이 없습니다.` : `${full(addDays(last.date, 1))}부터는 돌려받을 돈이 없습니다.`;
}

/** 회원권을 그만두는 날에서 찢은 모양. 넓이가 곧 돈이다: 쓴 돈, 위약금, 돌려받을 돈. 구멍은 한 달이나 한 번. */
export function ticket(kind, input) {
  const q = quote(kind, input), k = KINDS[kind], paid = Math.max(1, input.paid);
  const used = Math.min(q.used, paid), fee = Math.min(q.penalty, paid - used), part = (n) => `${((n / paid) * 100).toFixed(2)}%`;
  const holes = k.unit === "session" ? input.sessions : input.months, room = (n) => n / paid > 0.26;
  return `<div class="pass${holes > 24 ? " plain" : ""}${q.refund ? "" : " spent"}" style="--n:${holes}" aria-hidden="true"><div class="used" style="width:${part(used)}">${room(used) ? "<b>쓴 돈</b>" : ""}</div><div class="fee" style="width:${part(fee)}"></div><div class="back" style="width:${part(q.refund)}">${room(q.refund) ? "<b>돌려받을 돈</b>" : ""}</div></div><i class="dot" style="left:${((q.days / q.total) * 100).toFixed(2)}%" aria-hidden="true"></i>`;
}

/** 한 달권을 이어 산 것과 견준다. 값이 없거나 비교할 수 없는 업종이면 빈 글자. */
export function versus(kind, input, monthly) {
  const v = KINDS[kind].monthly ? versusMonthly(input, monthly) : null;
  if (!v) return "";
  const top = Math.max(v.spent, v.rolled), gap = Math.abs(v.rolled - v.spent);
  const row = (label, n, cls) => `<div class="${cls}"><span>${label}</span><i style="width:${((n / top) * 100).toFixed(1)}%"></i><b>${won(n)}</b></div>`;
  return `<p>${gap === 0 ? "두 쪽이 같습니다." : v.spent < v.rolled ? `중간에 그만둬도 ${input.months}개월권이 ${won(gap)} 쌉니다.` : `한 달권을 이어 사는 쪽이 ${won(gap)} 쌉니다.`}</p>${row(`${input.months}개월권을 그만두면`, v.spent, "long")}${row(`한 달권 ${v.months}번`, v.rolled, "month")}`;
}

/** 이용 중인 회원권이면 오늘 금액과 한 주 뒤에 줄어들 돈. 기간 밖이면 null. */
export function todayLine(kind, input, today) {
  if (KINDS[kind].unit === "session") return null;
  const now = { ...input, quit: today }, q = quote(kind, now), at = daysBetween(input.start, today) + 1;
  if (at < 1 || at > q.total) return null;
  const drop = q.refund - quote(kind, { ...input, quit: addDays(today, 7) }).refund;
  const week = drop > 0 ? `한 주 미루면 ${won(drop)} 줄어듭니다.` : "";
  return { days: at, week, text: `오늘 그만두면 ${won(q.refund)}을 돌려받습니다.${week && ` ${week}`}` };
}

/** 적어 둔 회원권을 다시 열 때마다 오늘 금액을 남긴다. prev는 오늘보다 앞서 마지막으로 본 날. 회원권을 고치면 새로 시작한다. */
export function visit(old, date, refund, sig) {
  if (!old?.last || old.sig !== sig || old.last.date > date) return { sig, last: { date, refund } };
  return old.last.date === date ? { ...old, last: { date, refund } } : { sig, last: { date, refund }, prev: old.last };
}

/** 적어 둔 회원권 한 장의 오늘 소식. 이용 중이 아니면 null. */
export function news(kind, mine, today, old) {
  const k = KINDS[kind], n = (v) => Number(String(v ?? "").replace(/[,\s]/g, ""));
  if (!k || k.unit === "session" || !(n(mine?.paid) > 0)) return null;
  const input = { paid: n(mine.paid), months: n(mine.months), start: mine.start };
  try {
    const line = todayLine(kind, input, today);
    if (!line) return null;
    const { refund } = quote(kind, { ...input, quit: today }), seen = visit(old, today, refund, `${input.paid}/${input.months}/${input.start}`), lost = seen.prev ? seen.prev.refund - refund : 0;
    return { seen, name: `${k.name} ${input.months}개월`, refund, slug: k.slug, since: lost > 0 ? `${day(seen.prev.date)}에 봤을 때보다 ${won(lost)} 줄었습니다.` : refund === 0 ? "이 기준으로는 돌려받을 돈이 없습니다." : line.week };
  } catch { return null; } // 적다 만 값
}

/** 달력에 넣을 일정. 학원은 금액이 줄기 전 마지막 날, 나머지는 고른 날. 전날 오전 9시에 알린다. */
export function calendar(kind, input, stamp, url = "") {
  const drop = KINDS[kind].rule === "academy" ? nextDrop(kind, input) : null;
  const on = drop?.last ?? input.quit, refund = drop?.before ?? quote(kind, input).refund, flat = (ymd) => ymd.replaceAll("-", "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//quit-day//KO", "BEGIN:VEVENT", `UID:${kind}-${flat(on)}@quit-day`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${flat(on)}`, `DTEND;VALUE=DATE:${flat(addDays(on, 1))}`, `SUMMARY:${KINDS[kind].name} 계속 다닐지 정하는 날`,
    `DESCRIPTION:이날까지 그만두겠다고 알리면 약 ${won(refund).replaceAll(",", "\\,")}을 돌려받습니다.`, ...(url ? [`URL:${url}`.replace(/(.{70})(?=.)/g, "$1\r\n ")] : []), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:그만두는 날", "TRIGGER:-PT15H", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

export function questions(kind) {
  const base = kind === "pt" ? ["환불할 때 1회 금액을 실제 낸 돈으로 나누나요, 할인 전 금액으로 계산하나요?", "담당 트레이너가 바뀌면 위약금 없이 그만둘 수 있나요?"]
    : kind === "academy" ? ["한 달 수업이 며칠에 시작해 며칠에 끝나고, 모두 몇 시간인가요?", "교재비나 등록비는 그만둘 때 돌려받을 수 있나요?"]
    : ["환불할 때 하루 금액을 실제 낸 돈으로 나누나요, 할인 전 금액으로 계산하나요?", "쉬는 기간(정지)은 이용일에서 빠지나요?"];
  return [...base, "그만두겠다고 누구에게 어떤 방법으로 알려야 하나요?", "이 내용이 계약서 몇 번째 항목에 있나요?"];
}

export function notice(kind, input) {
  const q = quote(kind, input), k = KINDS[kind];
  const span = k.unit === "session" ? `전체 ${q.total}회 중 ${q.days}회 이용` : `${full(input.start)} 시작, ${input.months}개월`;
  const when = k.unit === "session" ? "오늘 자로" : `${full(input.quit)} 자로`;
  return `안녕하세요. ${k.name} 계약(${span}, 결제 금액 ${won(input.paid)})을 ${when} 해지하겠습니다.\n${estimated(kind, input) ? `날짜로 계산하면 환불 금액은 약 ${won(q.refund)}이고, 실제 교습시간에 따라 달라질 수 있습니다.` : `기준대로 계산하면 환불 금액은 약 ${won(q.refund)}입니다.`} 계산이 다르면 근거와 금액, 환불 날짜를 문자로 알려 주세요.${k.rule === "academy" ? " 학원법 시행령에 따라 5일 안에 돌려주셔야 합니다." : ""}`;
}

/** 결과 링크에 담을 값. # 뒤에 붙이므로 서버로 가지 않는다. */
export const toLink = (kind, input) => new URLSearchParams({
  paid: input.paid, ...(KINDS[kind].unit === "session" ? { sessions: input.sessions } : { months: input.months, start: input.start }), quit: quote(kind, input).days,
  ...(KINDS[kind].monthly && input.monthly > 0 ? { monthly: input.monthly } : {}),
}).toString();

/** 링크에서 받은 값. 하나라도 틀리면 null이라 받은 사람의 화면을 바꾸지 않는다. */
export function fromLink(kind, hash) {
  const p = new URLSearchParams(hash.replace(/^#/, "")), k = KINDS[kind], session = k.unit === "session";
  const n = (key) => (/^\d{1,10}$/.test(p.get(key) ?? "") ? Number(p.get(key)) : NaN), comma = (x) => x.toLocaleString("ko-KR");
  const paid = n("paid"), quit = n("quit"), start = p.get("start") ?? "";
  if (p.has("monthly") && !(k.monthly && n("monthly") > 0 && n("monthly") <= MOST)) return null;
  try {
    const q = quote(kind, session ? { paid, sessions: n("sessions"), usedSessions: quit } : { paid, months: n("months"), start, quit: addDays(start, quit - 1) });
    if (!(quit <= q.total)) return null;
  } catch { return null; }
  return { paid: comma(paid), ...(session ? { sessions: String(n("sessions")) } : { months: String(n("months")), start }), ...(k.monthly ? { monthly: p.has("monthly") ? comma(n("monthly")) : "" } : {}), quit };
}
