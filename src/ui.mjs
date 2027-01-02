// 계산 화면. 입력을 읽어 view.mjs의 함수로 다시 그린다.
import { KINDS, MOST, addDays, daysBetween, addMonths, quote } from "./refund.mjs";
import { calendar, fromLink, hint, lines, news, notice, position, questions, result, ticket, toLink, todayLine, versus, won } from "./view.mjs";

const $ = (id) => document.getElementById(id);
const SEEN = "quit-day-seen", base = document.body.dataset.up;
const KEY = "quit-day-v1", kind = document.body.dataset.kind, k = KINDS[kind], session = k.unit === "session";
const FIELDS = session ? ["paid", "sessions"] : ["paid", "months", "start", ...(k.monthly ? ["monthly"] : [])];
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch {}
let touched = false; // 내가 고친 뒤에만 저장한다. 받은 링크나 AI가 적은 값을 보기만 할 때는 내 값을 덮어쓰지 않는다
let own = false; // 지금 값이 내가 적은 회원권인지. 예시나 받은 링크에서 날짜만 끄는 것은 내 것이 아니다
let current = null; // 지금 화면의 계산. 입력이 틀리면 null이라 앞 결과를 보내지 않는다
let picked = 0; // 고른 날. 기간을 고쳐 쓰는 동안 막대가 줄어도 잊지 않는다
const number = (id) => { const t = $(id).value.replace(/[,\s]/g, ""); return /^\d+$/.test(t) ? Number(t) : NaN; };
const now = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const buttons = () => ["share", "calendar"].map($).filter(Boolean);

function read() {
  const paid = number("paid");
  if (session) return { paid, sessions: number("sessions"), usedSessions: picked };
  const start = $("start").value;
  if (k.monthly && $("monthly").value.trim() && !(number("monthly") > 0 && number("monthly") <= MOST)) throw new Error("한 달권 값을 확인해 주세요");
  return { paid, months: number("months"), start, quit: start ? addDays(start, picked - 1) : "", ...(k.monthly ? { monthly: number("monthly") || null } : {}) };
}

function draw() {
  let input;
  try {
    input = read();
    quote(kind, input); // 입력이 잘못되면 날짜 계산 전에 알린다
    const total = session ? input.sessions : daysBetween(input.start, addMonths(input.start, input.months));
    $("quit").max = total;
    $("quit").value = picked;
    if (picked > total) input = session ? { ...input, usedSessions: total } : { ...input, quit: addDays(input.start, total - 1) };
  } catch (e) {
    current = null;
    for (const b of buttons()) b.disabled = true;
    $("error").textContent = `${e.message}.`;
    document.body.classList.add("invalid"); // 앞 금액과 문구를 남기지 않는다
    return;
  }
  $("error").textContent = "";
  document.body.classList.remove("invalid");
  const q = quote(kind, input);
  current = input;
  for (const b of buttons()) b.disabled = false;
  $("position").textContent = position(kind, input);
  $("refund").textContent = won(q.refund);
  $("chart").innerHTML = ticket(kind, input);
  $("quit").setAttribute("aria-valuetext", `${position(kind, input)} ${won(q.refund)}`);
  $("versus").innerHTML = versus(kind, input, input.monthly);
  $("hint").textContent = hint(kind, input);
  const today = todayLine(kind, input, now());
  $("today").hidden = !today;
  $("today").dataset.days = today?.days ?? "";
  $("today").querySelector("span").textContent = today?.text ?? "";
  $("lines").replaceChildren(...[...lines(kind, input), ["돌려받을 돈", won(q.refund)]].map(([a, b], i, all) => {
    const row = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = a; dd.textContent = b; row.append(dt, dd);
    if (i === all.length - 1) row.className = "total";
    return row;
  }));
  $("notice").textContent = notice(kind, input);
  if (!touched) return;
  saved[kind] = { ...Object.fromEntries(FIELDS.map((id) => [id, $(id).value])), quit: picked };
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {}
  greet(!$("mine").hidden);
}

function fill(values) {
  for (const id of FIELDS) if (values[id] !== undefined) $(id).value = values[id];
  $("quit").max = 1200;
  picked = Number(values.quit);
}

/** AI가 적은 회원권 가운데 고른 것을 표시한다. 내 값이면 null */
function mark(button) {
  document.querySelectorAll(".pick").forEach((b) => b.setAttribute("aria-pressed", String(b === (button ?? $("own")))));
  document.querySelectorAll(".quote").forEach((f) => (f.hidden = !button || f.dataset.quote !== button.dataset.quote));
}

const first = { ...Object.fromEntries(FIELDS.map((id) => [id, $(id).value])), quit: $("quit").value }; // 빌드할 때 넣은 값
function open() {
  const shared = fromLink(kind, location.hash), mine = shared ?? saved[kind];
  touched = false;
  own = !shared && Boolean(saved[kind]);
  fill({ ...(k.monthly ? { monthly: "" } : {}), ...(mine ?? first) });
  if (mine) mark(null);
  draw();
}

/** 적어 둔 회원권의 오늘 금액과, 지난번에 봤을 때와의 차이를 맨 위에 보여 준다. 본 금액은 이 기기에만 남긴다.
    처음 적는 동안에는 남기기만 한다. 맨 위에 새 칸이 생기면 입력하던 자리가 밀린다. */
function greet(show = true) {
  let seen = {};
  try { seen = JSON.parse(localStorage.getItem(SEEN)) ?? {}; } catch {}
  const rows = Object.keys(KINDS).map((id) => [id, news(id, saved[id], now(), seen[id])]).filter(([, r]) => r);
  $("mine").hidden = !show || !rows.length;
  $("mine").innerHTML = rows.map(([, r]) => `<a href="${base}${r.slug}/"><span>${r.name}, 오늘 그만두면</span><b>${won(r.refund)}</b><span>${r.since}</span></a>`).join("");
  if (!rows.length) return;
  try { localStorage.setItem(SEEN, JSON.stringify({ ...seen, ...Object.fromEntries(rows.map(([id, r]) => [id, r.seen])) })); } catch {}
}

const edited = () => { own = touched = true; mark(null); draw(); };
$("form").addEventListener("submit", (e) => e.preventDefault());
$("form").addEventListener("input", edited);
for (const id of ["paid", "monthly"]) $(id)?.addEventListener("change", () => { const n = number(id); if (n >= 0) $(id).value = n.toLocaleString("ko-KR"); draw(); });
$("quit").addEventListener("input", () => { picked = Number($("quit").value); touched = own; draw(); });
document.querySelectorAll(".pick").forEach((b) => b.addEventListener("click", () => {
  touched = false;
  own = b.id === "own" && Boolean(saved[kind]);
  if (b.id === "own") { fill({ ...first, ...(k.monthly ? { monthly: "" } : {}), ...saved[kind] }); mark(null); draw(); $("paid").focus(); $("paid").select(); return; }
  const comma = (n) => (n ? Number(n).toLocaleString("ko-KR") : "");
  fill({ paid: comma(b.dataset.paid), months: b.dataset.months, monthly: comma(b.dataset.monthly), start: first.start, quit: first.quit });
  mark(b);
  draw();
}));
$("today").querySelector("button").addEventListener("click", () => { picked = Number($("today").dataset.days); draw(); });

async function copy(button, text) {
  const before = button.dataset.label ??= button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = "복사했습니다"; } catch { button.textContent = "복사하지 못했습니다. 글을 길게 눌러 주세요"; }
  setTimeout(() => (button.textContent = before), 2000);
}
$("copy-q").addEventListener("click", (e) => copy(e.currentTarget, questions(kind).join("\n")));
$("copy-n").addEventListener("click", (e) => copy(e.currentTarget, $("notice").textContent));
$("share").addEventListener("click", async (e) => {
  if (!current) return;
  const button = e.currentTarget, url = `${location.origin}${location.pathname}#${toLink(kind, current)}`;
  const text = result(kind, current);
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { return await navigator.share({ title: document.title, text, url }); } catch (err) { if (err.name === "AbortError") return; }
  }
  copy(button, `${text}\n${url}`);
});
$("calendar")?.addEventListener("click", () => {
  if (!current) return;
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([calendar(kind, current, stamp, `${location.origin}${location.pathname}#${toLink(kind, current)}`)], { type: "text/calendar" }));
  a.download = "quit-day.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
addEventListener("hashchange", open);
open();
greet();
