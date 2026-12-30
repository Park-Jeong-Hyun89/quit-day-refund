import { KINDS, addDays, daysBetween, addMonths, quote } from "./refund.mjs";
import { chart, fromLink, hint, lines, notice, position, questions, toLink, won } from "./view.mjs";

const $ = (id) => document.getElementById(id);
const KEY = "quit-day-v1";
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch {}
let kind = document.body.dataset.kind;
let touched = true; // 받은 링크를 보기만 할 때는 내가 적어 둔 값을 덮어쓰지 않는다
let current = null; // 지금 화면의 계산. 입력이 틀리면 null이라 앞 결과를 보내지 않는다
let picked = 0; // 고른 날. 기간을 고쳐 쓰는 동안 막대가 줄어도 잊지 않는다
const number = (id) => { const t = $(id).value.replace(/[,\s]/g, ""); return /^\d+$/.test(t) ? Number(t) : NaN; };

function read() {
  const paid = number("paid"), at = picked;
  if (KINDS[kind].unit === "session") return { paid, sessions: number("sessions"), usedSessions: at };
  const start = $("start").value;
  return { paid, months: number("months"), start, quit: start ? addDays(start, at - 1) : "" };
}

function draw() {
  let input;
  try {
    input = read();
    quote(kind, input); // 입력이 잘못되면 날짜 계산 전에 알린다
    const total = KINDS[kind].unit === "session" ? input.sessions : daysBetween(input.start, addMonths(input.start, input.months));
    $("quit").max = total;
    $("quit").value = picked;
    if (picked > total) input = KINDS[kind].unit === "session" ? { ...input, usedSessions: total } : { ...input, quit: addDays(input.start, total - 1) };
  } catch (e) {
    current = null;
    if ($("share")) $("share").disabled = true;
    $("error").textContent = `${e.message}.`;
    document.body.classList.add("invalid"); // 앞 금액과 문구를 남기지 않는다
    return;
  }
  $("error").textContent = "";
  document.body.classList.remove("invalid");
  const q = quote(kind, input);
  current = input;
  if ($("share")) $("share").disabled = false;
  $("position").textContent = position(kind, input);
  $("refund").textContent = won(q.refund);
  $("chart").innerHTML = chart(kind, input);
  $("quit").setAttribute("aria-valuetext", `${position(kind, input)} ${won(q.refund)}`);
  $("hint").textContent = hint(kind, input);
  $("lines").replaceChildren(...[...lines(kind, input), ["돌려받을 돈", won(q.refund)]].map(([a, b], i, all) => {
    const row = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = a; dd.textContent = b; row.append(dt, dd);
    if (i === all.length - 1) row.className = "total";
    return row;
  }));
  $("notice").textContent = notice(kind, input);
  if (!touched) return;
  saved[kind] = { paid: $("paid").value, months: $("months").value, start: $("start").value, sessions: $("sessions").value, quit: picked };
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {}
}

function fill(values) {
  for (const id of ["paid", "months", "start", "sessions"]) if (values[id] !== undefined) $(id).value = values[id];
  $("quit").max = 1200;
  picked = Number(values.quit);
}

function show(next) {
  kind = next;
  const k = KINDS[kind];
  document.body.dataset.kind = kind;
  document.querySelectorAll("nav a").forEach((a) => a.dataset.kind === kind ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  $("title").textContent = `${k.name} 그만두면 얼마 돌려받나`;
  $("to").textContent = k.unit === "session" ? "모두 씀" : "끝나는 날";
  $("quit").setAttribute("aria-label", k.unit === "session" ? "쓴 횟수" : "그만두는 날");
  $("questions").replaceChildren(...questions(kind).map((t) => Object.assign(document.createElement("li"), { textContent: t })));
  const all = $("all-said");
  if (all) $("said").innerHTML = JSON.parse(all.content.textContent)[kind];
  const shared = all ? null : fromLink(kind, location.hash);
  touched = !shared;
  fill(shared ?? saved[kind] ?? { paid: k.paid.toLocaleString("ko-KR"), months: k.months ?? 12, start: "2027-01-04", sessions: k.sessions ?? 20, quit: kind === "pt" ? 5 : kind === "academy" ? 38 : 90 });
  draw();
}

$("form").addEventListener("submit", (e) => e.preventDefault());
$("form").addEventListener("input", () => { touched = true; draw(); });
$("paid").addEventListener("change", () => { const n = number("paid"); if (n >= 0) $("paid").value = n.toLocaleString("ko-KR"); draw(); });
$("quit").addEventListener("input", () => { picked = Number($("quit").value); touched = true; draw(); });
async function copy(button, text) {
  const before = button.dataset.label ??= button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = "복사했습니다"; } catch { button.textContent = "복사하지 못했습니다. 글을 길게 눌러 주세요"; }
  setTimeout(() => (button.textContent = before), 2000);
}
$("copy-q").addEventListener("click", (e) => copy(e.currentTarget, questions(kind).join("\n")));
$("copy-n").addEventListener("click", (e) => copy(e.currentTarget, $("notice").textContent));
$("share")?.addEventListener("click", async (e) => {
  if (!current) return;
  const button = e.currentTarget, url = `${location.origin}${location.pathname}#${toLink(kind, current)}`;
  const text = `${KINDS[kind].name}에 ${won(current.paid)}을 냈다면, ${position(kind, current)} ${won(quote(kind, current).refund)}을 돌려받아요.`;
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { return await navigator.share({ title: document.title, text, url }); } catch (err) { if (err.name === "AbortError") return; }
  }
  copy(button, `${text}\n${url}`);
});
if ($("all-said")) {
  const pick = () => Object.keys(KINDS).find((id) => `#${KINDS[id].slug}` === location.hash) ?? "gym";
  addEventListener("hashchange", () => show(pick()));
  show(pick());
} else {
  addEventListener("hashchange", () => show(kind));
  show(kind);
}
