// 화면 문구와 그림. 빌드할 때 첫 HTML을 만들고, 브라우저에서 같은 함수로 다시 그린다.
import { KINDS, addDays, quote, series, nextDrop } from "./refund.mjs";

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

/** 금액이 줄어드는 모양. 가로는 이용한 날이나 횟수, 세로는 돌려받을 돈. */
export function chart(kind, input) {
  const s = series(kind, input), W = 1000, H = 300, n = s.length - 1;
  const x = (i) => (i / n) * W, y = (r) => H - (r / Math.max(1, input.paid)) * H;
  let d = `M0 ${y(s[0].refund).toFixed(1)}`;
  for (const p of s.slice(1)) d += `H${x(p.i).toFixed(1)}V${y(p.refund).toFixed(1)}`;
  const at = quote(kind, input), cx = x(at.days).toFixed(1), cy = y(at.refund).toFixed(1);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="rest" d="${d}V${H}H0Z"/><path class="gone" d="M0 0H${cx}V${H}H0Z"/><path class="mark" d="M${cx} 0V${H}"/></svg><i class="dot" style="left:${(at.days / n) * 100}%;top:${(cy / H) * 100}%"></i>`;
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
}).toString();

/** 링크에서 받은 값. 하나라도 틀리면 null이라 받은 사람의 화면을 바꾸지 않는다. */
export function fromLink(kind, hash) {
  const p = new URLSearchParams(hash.replace(/^#/, "")), session = KINDS[kind].unit === "session";
  const n = (key) => (/^\d{1,10}$/.test(p.get(key) ?? "") ? Number(p.get(key)) : NaN);
  const paid = n("paid"), quit = n("quit"), start = p.get("start") ?? "";
  try {
    const q = quote(kind, session ? { paid, sessions: n("sessions"), usedSessions: quit } : { paid, months: n("months"), start, quit: addDays(start, quit - 1) });
    if (!(quit <= q.total)) return null;
  } catch { return null; }
  return { paid: paid.toLocaleString("ko-KR"), ...(session ? { sessions: String(n("sessions")) } : { months: String(n("months")), start }), quit };
}
